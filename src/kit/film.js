// Senaryodan filme. Bir film; oyuncu kadrosu, dekor ve adım adım yazılmış bir senaryodur:
//
//   export default film({
//     id: 'hello-film', set: 'meadow',
//     cast: { pip: { kind: 'critter', color: '#ff8fb3', at: [-3, 0] }, bolt: { kind: 'robot', at: [1.2, 0] } },
//     script: [
//       { shot: 'wide', title: 'HELLO', for: 2 },
//       { pip: ['walk', { to: [-0.4, 0] }] },
//       { shot: 'close:bolt', bolt: ['say', 'Oh! Hi there.'], pip: ['look', 'bolt'] },
//     ],
//   });
//
// Her adım, içindeki en uzun eylem kadar sürer (ya da `for` saniye). Aynı adımdaki eylemler birlikte başlar.
// Senaryo düz veridir (JSON olabilir); derleyici ondan saf "zaman → poz" fonksiyonları üretir.
import interBlack from '@fontsource/inter/files/inter-latin-900-normal.woff?url';
import interBold from '@fontsource/inter/files/inter-latin-700-normal.woff?url';
// latin-ext: Türkçe ve diğer Avrupa harfleri (İ, ş, ğ, ı, ő, ł…); yoksa bu harfler sistem yazı tipine düşer.
import interBlackExt from '@fontsource/inter/files/inter-latin-ext-900-normal.woff?url';
import interBoldExt from '@fontsource/inter/files/inter-latin-ext-700-normal.woff?url';
import * as THREE from 'three';
import { cachedArrays, buildCacheOpen, digest, digestSpec } from '../core/cache.js';
import { skillOptions, skillLevel, createSkills } from './skills/apply.js';
import { defineComposition, Stage, gradeOptions, restyle, outline, loadFont, createOverlay, Subtitles, textLetters, textPlane, speech, recorded, loadAudio, spring, clamp, lerp, smoothstep, Easing, hash1 } from 'vithree';
import { planFeet, footsAt, planSteps, stepsAt, FOOT_FPS } from './footwork.js';
import { createCharacter, CHARACTER_KINDS, QUAD_KINDS, animalSpecies, legOf, quadShape, isBeast, naturalScale, realistic } from './character.js';
import { GAITS, GAIT_NAMES, QUAD_GAITS, moodGait, quadGaitFor, planStride, stepGrid, HOP_A, HOP_B, strideScale, strideDist, stridePhase, travel, travelInv, turnSteps, quadCheatMean, BEAST_LEAP, settle, springKernel, springLag, visemeTrack, mouthShape, lineCues, saccade, glances, planBlinks, blinkAt, hash2 } from './motion.js';
import { createProp, PROP_KINDS, FOOD_KINDS } from './props.js';
import { HELD_TIP } from './props-more.js';
import { personSeat, personDims } from './person.js';
import { GRIP } from './person-body.js';
import { seated } from './person-aid.js';
import { personMind, hugGap, kneelsTo, KNEEL } from './person-act.js';
import { createSeat, SEATS } from './person-seat.js';
import { TIMED, AFTER_T, personaOf, startOf, moveBody } from './person-move.js';
import { TOON_ACTS, ownActing, toonBody, topple } from './toon-act.js';
import { bindSeats, bindBeds, napsAt, ROOM_SEATS } from './seating.js';
import { createCutout, checkCutout } from './cutout.js';
import { loadShape, isShapeFile } from './shape.js';
// Betik dosyaları (kind: shape): films/assets/ altında, adıyla anılır.
const SHAPE_FILES = { ...import.meta.glob('@project/films/assets/**/*.sculta', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../films/assets/**/*.sculta', { eager: true, query: '?url', import: 'default' }) };
const shapeFile = (name, who) => { for (const k in SHAPE_FILES) if (k.endsWith(`/films/assets/${name}`)) return SHAPE_FILES[k]; throw new Error(`Screenplay: ${who}: films/assets/${name} not found`); };
import { createModelActor, MODEL_PRESETS } from './modelactor.js';
import { createSet, setStyle } from './sets.js';
import { createWorld, prepareWorld, viewCost, WORLD_NAMES, worldDoors, doorRooms, worldFridges, fridgeRooms, worldShore } from './worlds.js';
import { DOOR_OPEN } from './interior.js';
import { FRIDGE } from './interior-furniture.js';
import { LOOKS, LOOK_NAMES } from './looks.js';
import { createBand, autoScore, MUSIC_STYLES } from './sound.js';
import { collectLines, resolveVoices, lineKey } from './voicelines.js';
import { musicCues, sfxCues, sfxItem } from './soundcues.js';
import { soundFile } from '../core/audio.js';
import { design, patternsReady } from './patterns.js';
import { mix, luma, contrast } from './palettes.js';
import { natureColors } from './color-words.js';
import { typeface, loadTypeface } from './typefaces.js';
import { seededFace } from './titleface.js';
import { subtitleOptions } from '../core/textlook.js';
import { exposureOptions } from '../core/exposure.js';
import { faceHit, lampOver, plateOf } from './lint.js';
import { sceneRim } from '../core/toon.js';
import { SKILL_RIGS } from './skills/light.js';
import { checkFields } from './validate.js';
import SCHEMA from '../../docs/screenplay.schema.json';
import { directShots } from './direct.js';
import { walkPath, bowPath, pathAt, pathHeading, freeSpot, meanAngle, faceAzimuth, viewChange, nearlySame, edgeCut, crowdCover, crowdCost, SOLO } from './staging.js';

// Kayıtlı sesler ve müzik dosyaları: films/voices/<film>/ ve films/music/ altından otomatik bulunur.
// Glob anahtarlarının öneki takma ada göre değişir (@project, @deps): dosyalar yolun sonuna göre bulunur.
const byTail = (map, tail) => { for (const k in map) if (k.endsWith(tail)) return map[k]; };
const VOICE_BANKS = import.meta.glob('@project/films/voices/*/manifest.json', { eager: true, import: 'default' });
const VOICE_FILES = import.meta.glob('@project/films/voices/*/*.mp3', { eager: true, query: '?url', import: 'default' });
const MUSIC_FILES = { ...import.meta.glob('@project/films/music/*.{mp3,wav,m4a,ogg}', { eager: true, query: '?url', import: 'default' }), ...import.meta.glob('../../films/music/*.{mp3,wav,m4a,ogg}', { eager: true, query: '?url', import: 'default' }) };
/**
 * Filmin ses bankası: replikler kayıtlarla eşlenir (bkz. voicelines.js). Dönen: { bank, ids, report }.
 * bank: { "konuşmacı|metin": kayıt } · ids: { aynı anahtar: replik kimliği } · report: kaydı olmayan, metni değişmiş ve boşta kalan kayıtlar.
 */
function voiceBank(id, scripts, castNames, own) {
  const m = id == null ? null : byTail(VOICE_BANKS, `/films/voices/${id}/manifest.json`), has = {};
  for (const [key, v] of Object.entries(m?.lines ?? {})) { const url = byTail(VOICE_FILES, `/films/voices/${id}/${v.file}`); if (url) has[key] = { ...v, url }; }
  const V = resolveVoices(collectLines(scripts, castNames), has), bank = {}, ids = {};
  for (const l of V.lines) { ids[l.key] = l.id; if (l.take) bank[l.key] = l.take; }
  const lines = V.lines.map(({ id, key, speaker, text, given, take }) => ({ id, key, speaker, text, given, recorded: !!take }));
  return { bank, ids, report: { bank: m ? id : null, lines, missing: m ? V.missing : [], changed: V.changed, unused: own ? V.unused : [] } }; // başka filmin bankası: artan kayıtlar olağandır
}
// Kaydın işlenmesi: karakterin `voice.recording` ayarı ile repliğin kendi pitch / tempo / gain değerleri birleşir.
const TAKE = { pitch: [-12, 12], tempo: [0.5, 2], gain: [0, 8] };
function takeOf(base, line, what) {
  for (const o of [base, line]) for (const [k, [lo, hi]] of Object.entries(TAKE)) if (o?.[k] != null && !(typeof o[k] === 'number' && o[k] >= lo && o[k] <= hi)) throw new Error(`${what}: ${k} must be a number from ${lo} to ${hi}`);
  return { pitch: (base?.pitch ?? 0) + (line?.pitch ?? 0), tempo: (base?.tempo ?? 1) * (line?.tempo ?? 1), gain: (base?.gain ?? 1) * (line?.gain ?? 1) };
}

const WALK_SPEED = 1.7; // birim/sn
const BITE_AT = 0.42; // yeme turunda ısırığın anı (0–1)
const CHEW = 3.2; // çiğneme hızı (1/sn): poz ve ses aynı sayıyı kullanır
const STRIDE = 3.4; // radyan/birim (iskeletli modeller; öteki oyuncularda adım bacak boyundan hesaplanır: bkz. motion.js → planStride)
// Altyazıdaki ad etiketi koyu bir bant üstünde durur: oyuncunun rengi koyuysa okunana kadar beyaza yaklaştırılır.
const tagColor = (c) => {
  if (typeof c !== 'string' || !/^#[0-9a-f]{6}$/i.test(c)) return '#5fd4ff';
  let out = c;
  for (let k = 0; k < 8 && luma(out) < 0.4; k++) out = mix(out, '#ffffff', 0.25);
  return out;
};
const STEP_KEYS = new Set(['shot', 'via', 'title', 'sub', 'for', 'gap', 'sfx', 'mark', 'note', 'shake', 'narrate', 'card']);
const STEP_SFX = ['sparkle', 'pop', 'impact', 'whoosh', 'thud', 'boing', 'step', 'clap', 'slide', 'bark', 'meow', 'purr', 'growl', 'moo', 'oink', 'squeak', 'baa', 'chirp', 'munch', 'door', 'shut', 'fridge'];
// Hayvan sesleri: n tekrar, each tekrarlar arası süre, pulse tek sesin süresi (sn). hold: tek ve uzun bir ses (`for` ile uzar).
const CRIES = {
  bark: { n: 2, each: 0.3, pulse: 0.17 }, oink: { n: 2, each: 0.3, pulse: 0.16 }, squeak: { n: 3, each: 0.17, pulse: 0.08 }, chirp: { n: 3, each: 0.16, pulse: 0.09 },
  meow: { n: 1, each: 0.95, pulse: 0.75 }, moo: { n: 1, each: 1.4, pulse: 1.2 }, baa: { n: 1, each: 1.05, pulse: 0.85 },
  purr: { hold: true, each: 2.2, pulse: 2.0 }, growl: { hold: true, each: 1.4, pulse: 1.2 },
};
// Türün sesi: konuşma tınısı (perde, dalga, formant), kendi sesi (`sound` eylemi) ve o sesin perdesi (size: küçük hayvan tiz).
// Konuşma hızı türe göre değişmez: replik süreleri, dolayısıyla filmin zamanlaması aynı kalır.
const ANIMAL_VOICE = {
  dog: { pitch: 390, wave: 'sawtooth', gain: 0.15, formant: 0.9, cry: 'bark', size: 1 },
  cat: { pitch: 640, wave: 'triangle', gain: 0.22, formant: 1.25, cry: 'meow', size: 1 },
  fox: { pitch: 560, wave: 'sawtooth', gain: 0.14, formant: 1.15, cry: 'bark', size: 1.45 },
  bunny: { pitch: 720, wave: 'triangle', gain: 0.2, formant: 1.3, cry: 'squeak', size: 0.85 },
  pig: { pitch: 330, wave: 'square', gain: 0.11, formant: 0.85, cry: 'oink', size: 1 },
  sheep: { pitch: 430, wave: 'sawtooth', gain: 0.14, formant: 1, cry: 'baa', size: 1 },
  bear: { pitch: 185, wave: 'sawtooth', gain: 0.17, formant: 0.7, cry: 'growl', size: 0.8 },
  cow: { pitch: 205, wave: 'triangle', gain: 0.26, formant: 0.72, cry: 'moo', size: 1 },
  mouse: { pitch: 880, wave: 'triangle', gain: 0.18, formant: 1.45, cry: 'squeak', size: 1.25 },
  deer: { pitch: 520, wave: 'triangle', gain: 0.22, formant: 1.1, cry: 'baa', size: 1.3 },
};
const animalVoice = (c) => { const sp = animalSpecies(c); return sp ? { ...(ANIMAL_VOICE[sp] ?? { pitch: 460, wave: 'triangle', gain: 0.22, formant: 1, cry: 'squeak', size: 1 }), k: c.natural ? 1 : clamp(Math.pow(c.scale ?? 1, -0.4), 0.6, 1.6) } : null; }; // k: boy → perde
const NARRATOR_KEYS = ['pitch', 'rate', 'wave', 'gain', 'spread', 'formant', 'label', 'labelColor', 'color', 'level', 'eleven', 'say', 'recording'];
const CARD_KEYS = ['title', 'sub', 'color', 'ink', 'for'];
// Eylemin yüze verdiği ruh hali (eylem sürerken). `fall` kendi içinde değişir: bkz. moodAt.
const ACT_MOOD = { cheer: 'happy', surprise: 'wow', sad: 'sad', hug: 'happy', clap: 'happy', laugh: 'happy', dance: 'happy', purr: 'happy', growl: 'angry' };
const MOOD_EASE = 0.25; // ruh hali geçişinin süresi (sn)
const ACTIONS = new Set(['say', 'walk', 'run', 'look', 'mood', 'jump', 'hop', 'wave', 'nod', 'shake', 'bow', 'spin', 'cheer', 'surprise', 'sad', 'dance', 'emote', 'show', 'hide', 'hold', 'carry', 'give', 'take', 'pick', 'put', 'drop', 'throw', 'sit', 'stand', 'point', 'hug', 'sleep', 'pause', 'clap', 'laugh', 'think', 'shrug', 'fall', 'shiver', 'facepalm', 'eat', 'whisper', 'yawn', 'stretch', 'drink', 'sound', 'bark', 'meow', 'purr', 'growl', 'moo', 'oink', 'squeak', 'baa', 'chirp', 'door', 'open', 'close', 'follow', 'pat']);
const DUR = { clap: 1.3, laugh: 1.6, think: 1.8, shrug: 1.1, fall: 2.4, shiver: 1.6, facepalm: 1.5, yawn: 2.0, stretch: 2.2, point: 1.3, hug: 1.9, sleep: 2.6, catch: 0.5, jump: 0.85, hop: 0.45, wave: 1.4, nod: 0.9, shake: 1.0, spin: 0.9, cheer: 1.5, emote: 1.3, surprise: 1.0, dance: 2.4, sad: 1.6, bow: 1.2, look: 0, mood: 0, face: 0, hide: 0, show: 0, pause: 0.5, eat: 2.4, drink: 3 };
// Dört ayaklılar eşyayı nerede taşır: ağızda ya da sırtta (eşya hayvana sığacak kadar küçülür; elle yazılan `scale` kazanır).
const CARRY_MODE = { ball: 'mouth', gift: 'back', apple: 'mouth', carrot: 'mouth', bone: 'mouth', fish: 'mouth', cake: 'back', cup: 'back', book: 'mouth', phone: 'mouth', letter: 'mouth', key: 'mouth', shape: 'mouth', flower: 'mouth', bouquet: 'mouth', bag: 'mouth', lantern: 'mouth', toy: 'mouth', plate: 'back', tray: 'back', bowl: 'back' };
const FOOD_LIE = { apple: [0.20, 0.12], carrot: [0.10, 0.05], bone: [0.10, 0.05], fish: [0.13, 0.05], cake: [0.30, 0.13], cup: [0.10, 0.30], bowl: [0.22, 0.10] }; // yerdeki yiyecek: ağzın değdiği yerin ortadan uzaklığı ve yüksekliği
const FOOD_BITE = { apple: 0.19, carrot: 0.1, bone: 0.1, fish: 0.13, cake: 0.36, cup: 0.4, bowl: 0.12 }; // yiyeceğin ağza gelen noktasının yüksekliği: yerken yüzü kapatmaz
const modelPreset = (c) => MODEL_PRESETS[c.model ?? (c.url || c.actor ? '' : 'robot')]; // kendi modelin (url) ya da kendi oyuncun (actor) hazır robotun ayarlarını almaz
const modelQuad = (c) => c.quad ?? modelPreset(c)?.quad ?? false; // dört ayaklı model: eşyayı ağzında taşır
const modelSits = (c) => !!{ ...modelPreset(c)?.clips, ...c.clips }.sit; // modelin oturma klibi var mı
const MOOD_NAMES = ['normal', 'happy', 'sad', 'wow', 'angry', 'scared', 'sleepy', 'shy', 'proud', 'disgusted', 'curious'];
// Yeni ruh hallerinin duruşa verdiği: [öne eğilme, baş eğimi, başın yana yatışı, baş dönüşü, boy, göz kapağı, bakış aşağı]. Eski beşi yalnız yüzden okunur.
const MOOD_BODY = { scared: [-0.07, -0.02, 0, 0, 0.975, 0, 0], sleepy: [0.03, 0.15, 0.05, 0, 0.985, 0.18, 0.2], shy: [0.02, 0.15, 0.11, 0.12, 0.985, 0, 0.35], proud: [-0.06, -0.10, 0, 0, 1.02, 0, 0.1], disgusted: [-0.08, -0.03, -0.07, 0.14, 1, 0, 0.1], curious: [0.09, 0.02, 0.17, 0, 1.005, 0, 0] };
const ON_FEET = new Set(['jump', 'hop', 'spin', 'dance', 'stretch']); // dört ayaklının ancak ayakta yaptığı eylemler
const SIT = { person: { sit: 1.5, stand: 1.0 }, other: { sit: 0.9, stand: 0.7 } }; // oturma ve kalkmanın kendi süresi (sn): iniş ve yerleşme; sonraki kesme hareketi gizlemesin
const SEAT_WORDS = [...SEATS, 'ground', ...ROOM_SEATS];
// Kapı: `open` ve `close` kolun önüne yürür, uzanır, kanat döner. `exit` kapıdan çıkar, `enter` dışarıdan girer; ikisi de kapıyı bulduğu gibi bırakır.
// El kolu bırakmaz: iterken gövde kanadın ardından eşiğe adım atar (kol uzanır), çekerken önce eşiğe gider, kolu tutar ve kanatla birlikte geri çekilir (bkz. doorStep, doorHand).
const DOOR_WORDS = ['open', 'close', 'enter', 'exit'], DOOR_STATES = ['open', 'closed'], DOOR_SWING = 0.9, DOOR_REACH = 0.35, DOOR_STEP = 1.0, DOOR_FREE = 0.25, DOOR_BACK = 1.0, KNOB_Y = 1.24, DOOR_VIEW = 0.7; // kanadın dönmesi, elin kola varması, (kapatırken) eşiğe adım, kolu bırakma, (açınca) kenara çekilme (sn); kolun yerden yüksekliği; yakın çekimde kameranın kapı duvarının dikmesinden menteşe yanına açısı (radyan)
/**
 * Kapının çevresindeki yerler: in (odada, kapının önü: geçecek olan buradan uzanır), past (odanın içi: açık kapıdan giren buraya kadar yürür, kapıyı tutanın önünde durmaz), hold (kolun yanı: açıp kenarda duran geçişi kapatmaz), sill (eşik: kanadı iten buraya kadar adım atar, çeken buradan tutar), out (kapının ardı; açık kanadın ucundan uzak, kol yanında),
 * side (koridorda, menteşe yanında, açık kanadın ve duvarın arkası: odadan görünmez), knob. d: kapı (bkz. interior.js → doorPlaces). Saf.
 */
const doorSpots = (d) => { const k = -d.s, at = (u, v) => [d.x + d.t[0] * u + d.n[0] * v, d.z + d.t[1] * u + d.n[1] * v]; if (d.kind === 'fridge') { const F = at(k * 0.24, 1.12); return { in: F, past: F, hold: F, sill: at(k * 0.6, 0.62), knob: at(k * 0.37, 0.06), shelf: at(0, 0.05 - FRIDGE.front) }; } return { in: at(k * 0.15, 0.66), past: at(-k * 0.25, 1.6), hold: at(k * 0.9, 0.6), sill: at(k * 0.05, -0.38), out: at(0, -1.7), side: at(-k * 1.2, -1.75), knob: at(k * d.w * 0.4, 0) }; };
// Buzdolabı kapılarla aynı düzeneği kullanır (C.doors içinde, kind: 'fridge'; bkz. interior.js → fridgePlaces). Kapağı odaya açılır: açan çeker, kapatan iter.
// Yerler: in/hold (kapağın süpürdüğü yayın dışı: çeken buraya geri çekilir, içine buradan bakar), sill (kulpun yanı: çeken önce buraya adım atar, iten kapakla buraya gelir), shelf (boş üst raf).
const FRIDGE_WORDS = ['fridge'], FRIDGE_VIEW = 1.05, FRIDGE_STEP = 1.2, FRIDGE_FREE = 0.7; // FRIDGE_FREE: kapak açıldıktan sonra gövdenin rafa dönmesi (sn; el kolu DOOR_FREE'de bırakır) · FRIDGE_STEP: çekmeden önce kulba adım (sn) · FRIDGE_VIEW: yakın çekimde kameranın kapağın dikmesinden kulp yanına açısı (radyan): el, kulp ve aydınlık iç birlikte görünür
/** Eli kolda olan oyuncu kapağı iter mi (gövde kanatla birlikte gider) yoksa çeker mi: oda kapısı açılırken, buzdolabı kapanırken itilir. */
const pushes = (d, to) => (d.kind === 'fridge' ? !to : !!to);
/** Odaya bakan topuzun k açıklığındaki yeri [x, z]: kanat menteşesinde koridora doğru döner (interior.js → liveDoors ile aynı ölçüler). Saf. */
const knobAt = (d, k) => { const th = DOOR_OPEN * clamp(k), c = Math.cos(th), s = Math.sin(th); if (d.kind === 'fridge') { const u = -d.s * (FRIDGE.hinge[0] + FRIDGE.reach * c - FRIDGE.out * s), v = FRIDGE.hinge[1] + FRIDGE.reach * s + FRIDGE.out * c; return [d.x + d.t[0] * u + d.n[0] * v, d.z + d.t[1] * u + d.n[1] * v]; } const u = -d.s * (-d.w / 2 + 0.9 * d.w * c + 0.1 * s), v = -0.9 * d.w * s + 0.1 * c; return [d.x + d.t[0] * u + d.n[0] * v, d.z + d.t[1] * u + d.n[1] * v]; };
/** Kapıların t anındaki açıklığı (0 kapalı … 1 açık), kapı sırasıyla. Zamanın kapalı fonksiyonu: world.update'e gider. */
const doorsAt = (C, t) => (C.doors ?? []).map((_, i) => { let k = C.doorInit?.[i] ?? 0; for (const m of C.doorMoves) if (m.door === i && t >= m.t0) k = lerp(k, m.to, io((t - m.t0) / (m.t1 - m.t0))); return k; });
/** Sahnenin başında kapıların hâli (0 kapalı, 1 açık): "set": { …, "door": "open" } ya da kapı adıyla { "front": "open", "side": "closed" }. Yoksa hepsi kapalı. */
function doorStart(spec, doors) {
  const v = typeof spec.set === 'object' ? spec.set?.door : undefined, bad = (msg) => { throw new Error(`Screenplay${spec.sceneLabel ?? ''}: set.door: ${msg}`); };
  if (v == null) return doors.map(() => 0);
  if (!doors.length) bad(`this set has no door that opens; only the rooms of the "home" set have one (${doorRooms().join(', ')})`);
  if (typeof v === 'string') { if (!DOOR_STATES.includes(v)) bad(`unknown state "${v}" (known: ${DOOR_STATES.join(', ')})`); return doors.map(() => (v === 'open' ? 1 : 0)); }
  if (typeof v !== 'object' || Array.isArray(v)) bad(`write "open", "closed", or one state per door: { "${doors[0].name}": "open" }`);
  for (const [k, s] of Object.entries(v)) { if (!doors.some((d) => d.name === k)) bad(`this room has no "${k}" door (it has: ${doors.map((d) => d.name).join(', ')})`); if (!DOOR_STATES.includes(s)) bad(`unknown state "${s}" for the ${k} door (known: ${DOOR_STATES.join(', ')})`); }
  return doors.map((d) => (v[d.name] === 'open' ? 1 : 0));
}
/** Kapıya bağlı yerleri (yürüyüş uçları, bakışlar, başlangıç) kapıların kesin yerine oturtur: derlemede en küçük odaya göre yazılmışlardır. Yeniden çağrılabilir. */
function bindDoors(C, doors) {
  if (!C.doorRefs?.length) return;
  C.doors = doors?.length === C.doorsEst.length ? doors : C.doorsEst; const S = C.doors.map(doorSpots);
  for (const r of C.doorRefs) if (r.key == null) [r.obj[0], r.obj[1]] = S[r.door][r.spot]; else r.obj[r.key] = [...S[r.door][r.spot]]; // key yoksa yerin kendisi (paylaşılan dizi) yazılır
  // Kapıya ya da buzdolabına yürüyüşün ardından gelen yürüyüş, onun vardığı yerden başlar. Varış yeri dekora göre taşınınca başlangıç eski yerde
  // kalıyordu: oyuncu yürüyüşün ilk karesinde eski yere ışınlanıyor, kadraj da onunla sıçrıyordu (midnight-snack: buzdolabını açıp pastaya uzanan).
  for (const n of C.names) for (const m of C.actors[n].moves) if (m.after && !C.doorRefs.some((r) => r.obj === m && r.key === 'src')) { const g = m.after.goal, f = m.src ?? m.from; if (Math.hypot(g[0] - f[0], g[1] - f[1]) > 1e-6) { m.src = [...g]; m.from = [...g]; m.dist = Math.hypot(m.goal[0] - g[0], m.goal[1] - g[1]); } }
  for (const n of C.names) for (const m of C.actors[n].moves) if (m.door != null) { const f = m.src ?? m.from; m.dist = Math.hypot(m.goal[0] - f[0], m.goal[1] - f[1]); }
}
const WHIP = 0.4; // savurma geçişinin süresi (sn)
const RACK = 0.7; // netliğin bir oyuncudan ötekine kayma süresi (sn)
const TURN_LEAD = 0.2; // yürüyüşten bu kadar önce (sn) gidilecek yöne dönülür
const TURN_BACK = 0.42; // yürüyüş bitince son duruşa dönüş süresi (sn)
const FLIP = 2.1; // bundan geniş dönüş (radyan) öteki yandan da yapılabilir
const turnSlow = (a) => clamp((a.shape.nose + a.shape.tail - 0.75) / 0.4, 1, 3.4); // gerçekçi hayvanın yerinde dönüşü gövde boyuyla uzar (köpek ve kedi 1, geyik 1,6, koyun 2,6, inek 3,4): gövde başın çevresinde döner, arka ayaklar uzun yol alır
/** Gerçekçi dört ayaklının yerinde d radyan dönme süresi (sn): arkasına 0,4 saniyede dönmez, geniş dönüş bir saniyeyi bulur; uzun gövdeli hayvan (inek, ayı) daha ağır döner. */
const quadTurn = (a, d) => (0.4 + 0.75 * clamp((Math.abs(d) - 0.6) / 2.2)) * (a.shape ? Math.min(1.7, Math.sqrt(turnSlow(a))) : 1);
/** Yürüyüşünü bitiren gerçekçi hayvanın d radyan geriye, duruşuna dönme süresi (sn): köpek 135°'yi 0,8 saniyede, inek bir buçuk saniyede alır. */
const quadBack = (a, d) => clamp(0.1 + 0.3 * Math.abs(d) * Math.sqrt(turnSlow(a)), TURN_BACK, 1.7);
// Yürüyenin ve yolundaki şeylerin yarı eni (birim, ölçek 1): derleme sırasında, model kurulmadan önce kullanılır. Yiyecek engel sayılmaz.
const GIRTH = { blob: 0.46, dog: 0.44, cat: 0.38, animal: 0.44, bird: 0.38, model: 0.4, cutout: 0.36, ball: 0.36, gift: 0.36, balloon: 0.12, umbrella: 0.14, sign: 0.14 };
const SET_PROP_GIRTH = { tree: 0.75, rock: 0.45, bush: 0.6, mushroom: 0.28 };
const girth = (a) => (FOOD_KINDS.includes(a.spec.kind) ? 0 : (GIRTH[a.spec.kind] ?? 0.36) * (a.spec.scale ?? 1));
const INSTANT = new Set(['look', 'mood', 'face', 'hide', 'show', 'follow']);
// Peşinden gitme (follow): oyuncunun kendi bir sonraki eylemine kadar sürer; replik, ruh hali, bakış ve ses onu bozmaz.
const FOLLOW_KEEPS = new Set(['say', 'whisper', 'mood', 'look', 'emote', 'sound', 'follow', 'show', 'hide']), FOLLOW_SIDES = ['left', 'right', 'behind'];
/** Peşinden gidenin lidere uzaklığı: yanında gövdeler değmez, arkasında burun sağrıya girmez. gap: yazarın istediği (daha azına inmez). */
const followGap = (a, b, side, gap) => { const w = (girth(a) + girth(b)) * 1.12, min = side === 'behind' ? (a.shape?.nose ?? girth(a)) + (b.shape?.tail ?? girth(b)) + 0.15 : w; return Math.max(min, gap ?? (side === 'behind' ? min + 0.35 : w + 0.2)); };
/** Liderin vardığı yere (g) ve yönüne (dir) göre peşinden gidenin yeri: solunda, sağında (liderin kendi solu ve sağı) ya da arkasında. */
const slotOf = (g, dir, side, gap) => (side === 'behind' ? [g[0] - Math.sin(dir) * gap, g[1] - Math.cos(dir) * gap] : [g[0] + Math.cos(dir) * gap * (side === 'left' ? 1 : -1), g[1] - Math.sin(dir) * gap * (side === 'left' ? 1 : -1)]);
const PLAIN = new Set(['jump', 'hop', 'wave', 'nod', 'shake', 'bow', 'spin', 'cheer', 'surprise', 'sad', 'dance', 'clap', 'laugh', 'think', 'shrug', 'shiver', 'facepalm', 'yawn', 'stretch', 'sleep', 'pause', 'sit', 'stand', 'eat', 'show', 'hide']); // yazı almayan eylemler: ["cheer", "wave"] iki eylem demek istemiştir
const SAYS = new Set(['say', 'whisper']); // replik eylemleri: fısıltı, alçak sesle ve eğilerek söylenen bir repliktir
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bump = (u) => Math.sin(Math.PI * clamp(u)); // 0→1→0
const io = (u) => Easing.inOutCubic(clamp(u));

/**
 * Bir oyuncunun adımdaki eylemleri: "wave" · ["say", "Hi"] · ya da liste: [["mood", "sad"], ["say", "Hi"]]. Listede anlık eylemler
 * (look, mood, face, hide, show) ve en çok bir süreli eylem bulunur; anlıklar önce uygulanır. fail(ileti): hata bildirici.
 */
function actionsOf(raw, fail = (m) => { throw new Error(m); }) {
  if (!Array.isArray(raw) || !Array.isArray(raw[0])) return [raw];
  const name = (v) => (Array.isArray(v) ? v[0] : v), timed = raw.filter((v) => !INSTANT.has(name(v))), kinds = raw.map(name);
  if (timed.length > 1) fail(`${timed.map((v) => `"${name(v)}"`).join(' and ')} cannot share a step: a character does one timed action per step. Put them in two steps (only ${[...INSTANT].filter((x) => x !== 'face').join(', ')} may stand next to a timed action)`);
  for (const k of INSTANT) if (kinds.filter((x) => x === k).length > 1) fail(`"${k}" is written twice in one step`);
  return [...raw.filter((v) => INSTANT.has(name(v))), ...timed];
}

/**
 * Yeri yazılmamış küçük eşya, ortasında sabit bir masa olan odada masaya konur: { pasta: [x, z] }. Eskiden oyuncuların sırasında, yerde duruyordu.
 * Masaların yeri docs/screenplay.md → Rooms and a street tablosundadır; eşya ortadaki takımın iki yanına, öndeki kenara yakın dizilir.
 */
const TABLES = { kitchen: { z: -0.66, x: [0.44, -0.44, 0.2, -0.2] }, living: { z: -0.84, x: [0.3, -0.3, 0.08] } }, LAID = new Set(['apple', 'carrot', 'fish', 'cake', 'cup', 'plate', 'tray', 'book', 'phone', 'letter', 'key', 'bowl', 'lantern', 'bouquet', 'flower']);
function onTable(spec) {
  const set = spec.set, T = set?.preset === 'home' ? TABLES[set.room ?? 'living'] : set === 'home' ? TABLES.living : null, out = {}; if (!T) return out;
  const free = Object.entries(spec.cast).filter(([, c]) => LAID.has(c.kind) && c.at == null && !c.heldBy && !c.hidden);
  if (free.length <= T.x.length) free.forEach(([n], i) => { out[n] = [T.x[i], T.z]; });
  return out;
}

/**
 * Çekimi yazılmamış adımın çekimi; eskisi sürecekse null. Bir kişiye bağlı çekim (yakın, bel, izleme, omuz üstü) sürerken o kişi durur da başkası oynarsa kamera
 * boşta kalan yüzde takılı kalıyordu: konuşanı, seveni, sevineni kimse görmüyordu. Kamera oynayana geçer: konuşan yakından, iki kişilik iş iki kişiyle,
 * tek kişinin işi bütün gövdeyle, kalabalık geniş. Yazılmış grup çekimlerine dokunulmaz.
 */
function autoShot(step, held, A, names) {
  if (!held || step.card != null) return null;
  const now = parseShot(held.spec, names), on = [].concat(now.on); if (!held.auto && !['close', 'medium', 'track', 'over'].includes(now.type)) return null;
  const busy = [];
  for (const n of names) {
    if (A[n].isProp || step[n] == null) continue;
    const act = actionsOf(step[n], () => {}).map((v) => (Array.isArray(v) ? v : [v])).find(([name]) => !INSTANT.has(name));
    if (act) busy.push([n, ...act]);
  }
  if (!busy.length || (held.auto ? busy.every(([n]) => on.includes(n)) : busy.some(([n]) => on.includes(n)))) return null; /* çekimi motor seçtiyse, kadroda olmayan biri de oynayınca yeniden seçer */
  if (step.title) return 'wide';
  const folk = new Set(busy.map(([n]) => n)), [who, name, arg] = busy[0];
  if (busy.length === 1 && SAYS.has(name)) return `close:${who}`;
  for (const [, , a] of busy) for (const m of [typeof a === 'string' ? a : null, a?.who, a?.to, a?.from]) if (typeof m === 'string' && A[m] && !A[m].isProp) folk.add(m);
  return folk.size === 1 ? `full:${who}` : folk.size === 2 ? `two:${[...folk].join(',')}` : 'wide';
}

/** Bir adımın tek satırlık özeti: zaman çizelgesi ve `vithree info` için. */
function describeStep(step, A) {
  const out = [];
  if (step.title) out.push(`title "${step.title}"`);
  if (step.card != null) out.push(`card "${typeof step.card === 'string' ? step.card : step.card?.title ?? step.card?.sub ?? ''}"`);
  if (step.narrate != null) out.push(`narrate "${typeof step.narrate === 'string' ? step.narrate : step.narrate?.text ?? ''}"`);
  for (const [k, v] of Object.entries(step)) {
    if (!A[k]) continue;
    for (const one of actionsOf(v, () => {})) {
    const [name, arg] = Array.isArray(one) ? one : [one];
    const detail = typeof arg === 'string' ? (SAYS.has(name) ? ` "${arg}"` : ` ${arg}`)
      : SAYS.has(name) && arg?.text ? ` "${arg.text}"${arg.to ? ` → ${arg.to}` : ''}`
      : (name === 'follow' || name === 'pat') && arg?.who ? ` ${arg.who}${arg.side ? ` (${arg.side})` : ''}`
      : name === 'drink' && typeof arg?.prop === 'string' ? ` ${arg.prop}`
      : arg?.to ? ` → ${Array.isArray(arg.to) ? `[${arg.to.join(', ')}]` : arg.to}` : name === 'door' && arg?.do ? ` ${arg.do}${arg.which ? ` (${arg.which})` : ''}` : '';
    out.push(`${k} ${name}${detail}`);
    }
  }
  return out.join(' · ') || (step.shot ? 'cut' : 'pause');
}

/** Senaryoyu zaman çizelgesine çevirir. Saf veri işler; three.js gerektirmez. */
/** Dört ayaklının adım planı. Yazılan sürede bacağın atabileceğinden çok döngü gerekiyorsa (fare 0,5 sn'de 5 m) döngü sayısı saniyede 8 ile sınırlanır: az sayıda uzun sıçrayış, ayak yerde kısa kalır ama kaymaz. */
// İki ayaklının bir saniyede atabileceği adım: yürürken ~3, koşarken ~4,4. Süresi yazılmış (`for`) yürüyüş bundan sık adım istiyorsa adım sayısı azalır
// (adım uzar, gerekirse havada kalır); yoksa kısa adımlı tarzlarda (sneak) bacak iki karede öne atılıyordu (lint: pop).
const CADENCE = { walk: 3.05, run: 4.4, skip: 1.65 /* sekmenin her adımında bir de sıçrama vardır: ayak iki kez basar */ };
function bipedStride(dist, len, gait, leg) { const G = GAITS[gait], cap = gait === 'skip' ? CADENCE.skip : G.duty < 0.4 ? CADENCE.run : CADENCE.walk; let pl = planStride(dist, G, leg, leg.scale); if (pl.steps / len > cap && pl.steps > 1) pl = planStride(dist, G, leg, leg.scale, Math.max(1, Math.floor(cap * len))); return pl; }
/** Yerden yiyen hayvanın geri çekilme süresi: sokulduğu kadar sürede geri çekilir, ama yemeye en az bir saniye kalır (uzun sokulan ya da önce dönen hayvan yemeden kalkmasın). */
export const eatBack = (len, tc) => Math.max(0.85, Math.min(tc * 0.92 + 0.25, len - tc - 1));
const SLOW_CADENCE = { shuffle: 1.6, tired: 1.5, sneak: 1.4, march: 2.0 /* uygun adım dakikada ~120'dir; adımı kısalınca hızı korumak için 164'e çıkıyordu */ }; /* gizlice yürüyen yavaş, uzun, temkinli adım atar (~84 adım/dk; ölçülen 166 idi) */ // ağır yürüyüş tarzlarında insanın adım sıklığı (adım/sn)
const QUAD_ACC = 3; // dört ayaklının kısa yaklaşmada hızlanma ve yavaşlama ivmesi (dünya birimi/sn²)
function quadStride(dist, len, qg, leg) { const Q = QUAD_GAITS[qg]; let pl = planStride(dist, Q, leg, leg.scale); if (pl.steps / 2 / len > 8) pl = planStride(dist, Q, leg, leg.scale, Math.max(1, Math.floor(8 * len)) * 2); return pl; }
export function compileScript(spec) {
  // Engelin çevresinden dolanan yürüyüş: yol ancak bütün senaryo derlenince bilinir. Süre düz mesafeden kalırsa kişi hızlanır;
  // bu yüzden senaryo, dolanan yürüyüşlerin gerçek yol uzunluğuyla bir kez daha derlenir (süre, adımlar ve sonraki her şey ona göre kayar).
  let C = compileAll(spec), detour = null;
  for (let pass = 0; pass < 2; pass++) {
    let more = false;
    for (const n of C.names) C.actors[n].moves.forEach((m, i) => { const k = `${n}:${i}`; if (m.path && !m.path.blocked && !m.legacy && !m.fixed && m.door == null && m.path.len > (m.timed ?? m.dist) * 1.04 + 0.08) { (detour ??= {})[k] = Math.max(detour[k] ?? 0, m.path.len); more = true; } });
    if (!more) break;
    C = compileOnce({ ...spec, detour });
  }
  return C;
}
/** Yanlışların listesinden tek hata: her satır bir yanlış (`lines`: validate.js öneriyi ve şema iletilerini satır satır ekler). */
const faultError = (lines) => Object.assign(new Error(lines.join('\n  ')), { lines });
const HANDLING = Object.fromEntries([['hands', ['give', 'take', 'pick', 'put', 'hold', 'carry', 'drop', 'throw']], ['door', ['door', 'open', 'close']], ['seat', ['sit', 'stand']]].flatMap(([k, L]) => L.map((x) => [x, k]))); // sonraki adımların hâlini değiştiren eylemler
/**
 * Derler; yanlış varsa hepsini bir kerede söyler. Derleyici bir yanlışta durur: o eylem senaryonun kopyasından çıkarılır ve yeniden derlenir, ta ki başka yanlış kalmayana dek.
 * Eli dolu olana eşya gelince derleme durmaz, eskisi bırakılmış sayılır (flaws). Çıkarılan eylemin yol açtığı yanlışlar (alınamayan eşyayı vermek) ayrıca sayılmaz (doubt).
 */
function compileAll(spec) {
  const found = [], doubt = new Map(), doubtful = (i, ...who) => who.some((n) => doubt.get(n) < i), note = (i, n) => { if (typeof n === 'string' && !(doubt.get(n) <= i)) doubt.set(n, i); };
  const propsOf = (arg) => [typeof arg === 'string' ? arg : null, arg?.prop].filter((v) => typeof v === 'string');
  let now = spec, flaws = [];
  for (let pass = 0; pass < 16; pass++) {
    let err = null; flaws = [];
    try { const C = compileOnce(now, flaws); if (!found.length && !flaws.length) return C; } catch (e) { err = e; }
    for (const f of flaws) note(f.step, f.held);
    if (!err) break;
    if (err.step == null) { if (!found.length && !flaws.length) throw err; if (err.constructor === Error) found.push({ step: 1e9, text: err.message }); break; }
    const { step: i, cur } = err, [type, arg] = cur?.raw === undefined ? [] : [cur.raw].flat(), moves = HANDLING[type];
    if (!(moves && doubtful(i, `${cur.n}:${moves}`, ...propsOf(arg)))) found.push({ step: i, text: err.message });
    if (moves) { if (type !== 'put') note(i, `${cur.n}:${moves}`); for (const p of propsOf(arg)) note(i, p); }
    const step = { ...now.script[i] };
    if (cur) { const rest = cur.raw !== undefined && Array.isArray(step[cur.n]?.[0]) ? step[cur.n].filter((v) => v !== cur.raw) : []; if (rest.length) step[cur.n] = rest; else delete step[cur.n]; }
    else for (const k of Object.keys(step)) if (['shot', 'sfx', 'card', 'narrate'].includes(k) || (!STEP_KEYS.has(k) && !spec.cast[k])) delete step[k];
    now = { ...now, script: now.script.map((v, k) => (k === i ? step : v)) };
  }
  for (const f of flaws) if (!doubtful(f.step, `${f.who}:hands`, f.prop)) found.push({ step: f.step, text: f.text });
  throw faultError([...new Set(found.sort((p, q) => p.step - q.step).map((f) => f.text))]);
}
function compileOnce(spec, flaws = []) {
  const names = Object.keys(spec.cast);
  const laid = onTable(spec), row = names.filter((n) => !laid[n]); // yeri yazılmamış küçük eşya: masası belli odada masanın üstünde başlar
  const A = {}, natural = names.some((n) => spec.cast[n].kind === 'person'); // insanın yanında hayvan ve yiyecek gerçeğe yakın boydadır
  names.forEach((n, i) => {
    // `actor: (ctx) => oyuncum`: kendi oyuncun. Zaman çizelgesinde iskeletli model gibi işlenir (adımı kendi atar), pozun tamamını alır.
    let c = typeof spec.cast[n].actor === 'function' ? { ...spec.cast[n], kind: 'model' } : spec.cast[n];
    c = natureColors(c); // "brown" kahverengidir (color-words.js)
    if (natural && c.scale == null) { const k = naturalScale(c); if (k !== 1) c = { ...c, scale: k, natural: true }; }
    if (c.actor != null && typeof c.actor !== 'function') throw new Error(`Screenplay: "actor" for ${n} must be a function (ctx) => actor; see "Your own character" in docs/screenplay.md`);
    if (c.kind != null && c.kind !== 'model' && c.kind !== 'cutout' && !PROP_KINDS.includes(c.kind) && !CHARACTER_KINDS.includes(c.kind)) throw new Error(`Screenplay: unknown kind "${c.kind}" for ${n} (known: ${[...CHARACTER_KINDS, 'model', 'cutout', ...PROP_KINDS].join(', ')})`);
    if (c.kind === 'cutout') checkCutout(c, n);
    if (c.kind === 'shape') { if (typeof c.shape !== 'string' || !c.shape.trim()) throw new Error(`Screenplay: ${n} is a "shape" and needs "shape": a Sculta script like "body = cyl(0.03, 0.1)", or a .sculta file in films/assets/, got ${JSON.stringify(c.shape)}`); if (isShapeFile(c.shape)) shapeFile(c.shape.trim(), n); }
    else if (c.shape != null) throw new Error(`Screenplay: ${n}: "shape" belongs to "kind": "shape", and ${n} is a ${c.kind ?? 'kid'}`);
    A[n] = { name: n, spec: c, seed: i * 1.7 + 0.3, self: i * 1.7 + 0.3 + (c.kind === 'person' ? selfOf(n, c) : 0), own: PROP_KINDS.includes(c.kind) || QUAD_KINDS.includes(c.kind) ? i * 1.7 + 0.3 : 0.3 + selfOf(n, c), shape: quadShape(c), leg: PROP_KINDS.includes(c.kind) || c.kind === 'model' || c.kind === 'cutout' ? null : legOf(c), gest: [], react: [], cues: [], start: c.at ?? laid[n] ?? [row.indexOf(n) * 1.5 - (row.length - 1) * 0.75, 0], placed: c.at != null || !!laid[n] || (!!c.hidden && !spec.script.some((st) => st?.[n] != null)) /* bu sahnede yok: komşularını itmez */, moves: [], faces: [], moods: [[0, c.mood ?? 'normal']], acts: [], lines: [], vis: [[0, c.hidden ? 0 : 1]], pos: null, isProp: PROP_KINDS.includes(c.kind), attach: [], holds: [], sits: [], bites: [], eaten: 0 };
    A[n].pos = [...A[n].start];
    if (c.facing != null) A[n].faces.push({ t: -1, kind: 'angle', value: c.facing, body: 1 });
  });
  // Yeri yazılmamış komşular 1,5 birim arayla dizilir; birbirine dönünce burunları (ya da kuyrukları) değecek kadar uzun hayvanlarda ara gövdelere göre açılır.
  { let sum = 0; const reach = (a) => (a.shape ? Math.max(a.shape.nose, a.shape.tail * 0.9) : girth(a)), more = names.map((n, i) => { const a = A[n], b = A[names[i - 1]]; return (sum += !b || a.placed || b.placed || (!a.shape && !b.shape) ? 0 : Math.max(0, reach(a) + reach(b) + 0.35 - 1.5)); });
    if (sum > 0) names.forEach((n, i) => { const a = A[n]; if (!a.placed) { a.start = [a.start[0] + more[i] - sum / 2, 0]; a.pos = [...a.start]; } }); }
  const shots = [], titles = [], subtitles = [], sfx = [], marks = {}, steps = [], shakes = [], narration = [], cards = [], early = [];
  const talks = [], looks = [], follows = []; // otomatik bakış için: replikler ve açık bakış komutları
  const cries = []; // hayvan seslerinin aralıkları: müzik altlarında kısılır
  const doorList = worldDoors(spec.set), fridges = worldFridges(spec.set), openable = [...doorList, ...fridges], doorOpen = [...doorStart(spec, doorList), ...fridges.map(() => 0)], doorInit = [...doorOpen], doorMoves = [], doorRefs = []; // açılan kapılar (yalnız `home`): yaklaşık yerleri, o anki hâlleri, kanat hareketleri
  // Buzdolabının rafında başlayan eşya: cast: { cake: { kind: 'cake', at: 'fridge' } }
  for (const n of names) if (typeof A[n].spec.at === 'string') {
    const bad = (msg) => { throw new Error(`Screenplay${spec.sceneLabel ?? ''}: ${msg}`); };
    if (!FRIDGE_WORDS.includes(A[n].spec.at)) bad(`unknown place "${A[n].spec.at}" for ${n} (known: ${FRIDGE_WORDS.join(', ')}); or write "at": [x, z]`);
    if (!A[n].isProp) bad(`${n} is not a prop and cannot start in the fridge; write "at": [x, z]`);
    if (!fridges.length) bad(`${n} starts in the fridge, but this set has none; only these rooms of the "home" set have one: ${fridgeRooms().join(', ')}`);
    if (names.some((m) => m !== n && A[m].inside != null)) bad(`only one prop fits on the free shelf of the fridge, and ${names.find((m) => m !== n && A[m].inside != null)} is already there`);
    const at = doorSpots(fridges[0]).shelf; A[n].start = at; A[n].pos = at; A[n].inside = doorList.length; doorRefs.push({ obj: at, door: doorList.length, spot: 'shelf' });
  }
  const start = spec.start ?? 0;
  let t = start + (spec.lead ?? 0.3);
  // Eşya en baştan bir oyuncunun elinde olabilir: cast: { gift: { kind: 'gift', heldBy: 'pip' } }
  for (const n of names) {
    const h = A[n].spec.heldBy;
    if (h && A[h]) { A[n].attach.push({ t: -1, to: h }); A[h].holds.push([-1, n]); }
  }

  const auto = cameraOf(spec) === 'auto'; // çekimleri motor seçer: plan bütün adımların süresi belli olunca çıkar (planShots)
  let cur = null; // derlenmekte olan eylem: { n: oyuncu, raw: yazılışı }
  const placed = (i, msg) => `Screenplay${spec.sceneLabel ?? ''}, step ${i + 1}: ${msg}`, fail = (i, msg) => { throw Object.assign(new Error(placed(i, msg)), { step: i, cur }); };
  // Aynı anda aynı şeyi yapan oyuncular birbirinin kopyası gibi kıpırdamaz: ikincisi ve sonrakiler bir iki kare geç başlar (sn). Ritme bağlı (dans), tekrarsız ya da ikisinin birlikte yaptığı eylemler gecikmez.
  const ECHO = new Set(['jump', 'hop', 'cheer', 'laugh', 'wave', 'surprise', 'shrug', 'nod', 'shake', 'think', 'facepalm', 'yawn', 'stretch', 'bow', 'shiver', 'clap', 'look', 'walk']);
  const echo = (n, list, type, t) => { if (!ECHO.has(type) || A[n].isProp) return 0; const k = names.filter((b) => b !== n && !A[b].isProp && A[b][list].some((x) => x.type === type && Math.abs(x.base - t) < 0.02)).length; return k ? [0.10, 0.05, 0.14, 0.08][(k - 1) % 4] : 0; };
  for (const [si, step] of spec.script.entries()) {
    let dur = 0; cur = null;
    for (const k of Object.keys(step)) if (!STEP_KEYS.has(k) && !A[k]) fail(si, `"${k}" is neither a step option nor a cast member (cast: ${names.join(', ')})`);
    if (step.shot && typeof step.shot === 'object' && step.shot.type != null && !SHOTS[step.shot.type]) fail(si, `unknown shot type "${step.shot.type}" (known: ${Object.keys(SHOTS).join(', ')})`);
    if (step.shot && typeof step.shot === 'string' && !SHOTS[step.shot.split(':')[0]]) fail(si, `unknown shot "${step.shot}" (known: ${Object.keys(SHOTS).join(', ')})`);
    const seen = typeof step.shot === 'string' ? step.shot.split(':')[1]?.split(',') : step.shot?.on; // çekimin adlandırdıkları kadroda olmalı
    for (const n of seen ? [].concat(seen) : []) if (!A[n]) fail(si, `unknown name "${n}" in the shot (known: ${names.join(', ')})`);
    if (step.shot?.focus != null) { // netlik kaydırma: bir ya da iki oyuncu adı
      const F = [].concat(step.shot.focus);
      if (!F.length || F.length > 2 || F[0] === F[1]) fail(si, '"focus" takes one name, or two different names: ["mia", "bo"] moves the focus from mia to bo');
      for (const n of F) if (!A[n]) fail(si, `unknown name "${n}" in "focus" (known: ${names.join(', ')})`);
      if (step.shot.focusAt != null && !(step.shot.focusAt >= 0)) fail(si, '"focusAt" is the second of the shot at which the focus starts to move (0 or more)');
    } else if (step.shot?.focusAt != null) fail(si, '"focusAt" needs "focus": ["mia", "bo"]');
    if (step.mark) marks[step.mark] = t;
    if (step.shake) shakes.push({ t, amp: step.shake === true ? 1 : +step.shake });
    const cut = step.shot || (auto ? null : autoShot(step, shots.at(-1), A, names));
    steps.push({ index: si + 1, t, label: describeStep(step, A), shot: cut ? (typeof cut === 'string' ? cut : cut.type ?? 'full') : null });
    if (cut && step.via === 'whip' && shots.length) sfx.push({ t: Math.max(0, t - WHIP / 2), type: 'whoosh', len: WHIP });
    if (cut) shots.push({ t, spec: cut, via: step.via ?? null, step: si, ...(!step.shot && { auto: true }) });
    if (step.title) { titles.push({ t, text: step.title, sub: step.sub ?? null, dur: step.for ?? 2.6 }); dur = Math.max(dur, step.for ?? 2.6); sfx.push({ t: t + 0.15, type: 'sparkle' }); }
    for (const v of step.sfx ? [].concat(step.sfx) : []) {
      let o; if (typeof v === 'string' && !STEP_SFX.includes(v)) fail(si, `unknown sfx "${v}" (known: ${STEP_SFX.join(', ')})`);
      try { o = sfxItem(v, STEP_SFX, 'sfx'); } catch (err) { fail(si, err.message); }
      const e = { t: Math.max(0, t + (o.delay ?? 0)), ...(o.gain != null && { gain: o.gain }) };
      sfx.push(o.file ? { ...e, type: 'file', file: o.file } : CRIES[o.type] ? { ...e, type: 'cry', name: o.type, pitch: 1, len: CRIES[o.type].pulse } : { ...e, type: o.type });
    }
    // Tam ekran kart: dekoru örten düz renkli bir perde, ortasında yazı (bölüm arası, "Bu sırada…").
    if (step.card != null) {
      const c = typeof step.card === 'string' ? { title: step.card } : step.card;
      if (!c || typeof c !== 'object' || Array.isArray(c)) fail(si, 'card needs a title as text, or { title, sub, color, ink, for }');
      for (const k of Object.keys(c)) if (!CARD_KEYS.includes(k)) fail(si, `unknown card option "${k}" (known: ${CARD_KEYS.join(', ')})`);
      if (typeof c.title !== 'string' && typeof c.sub !== 'string') fail(si, 'card needs a title or a sub');
      const len = c.for ?? step.for ?? 2.6;
      // Sahnenin ilk adımındaki kart sahne geçişinden önce kapanır: yeni mekân perdenin arkasında gelir.
      cards.push({ t, t0: si === 0 && start > 0 ? start - 0.35 : t, dur: len, title: c.title ?? '', sub: c.sub ?? null, color: c.color ?? null, ink: c.ink ?? null });
      dur = Math.max(dur, len);
    }
    // Anlatıcı: görünmeyen bir ses. Kimse ona dönmez (bakış planına girmez); altyazısı eğik yazılır.
    if (step.narrate != null) {
      const N = spec.narrator ?? {}, text = typeof step.narrate === 'string' ? step.narrate : step.narrate?.text;
      if (typeof text !== 'string' || !text.trim()) fail(si, 'narrate needs the line as text, or { text }');
      const o = typeof step.narrate === 'object' ? step.narrate : null, key = lineKey('narrator', text, o?.id), rec = spec.voiceBank?.[key], K = takeOf(null, o, `Screenplay${spec.sceneLabel ?? ''}, step ${si + 1}: narrate`), R = takeOf(N.recording, o, 'Screenplay: narrator.recording');
      const line = rec ? recorded(text, { at: t + 0.1, duration: rec.duration, env: rec.env, lead: rec.lead, file: rec.url, pitch: R.pitch, tempo: R.tempo, gain: (N.level ?? 1) * R.gain })
        : speech(text, { at: t + 0.08, pitch: (N.pitch ?? 225) * Math.pow(2, K.pitch / 12), rate: (N.rate ?? 10.5) * K.tempo, wave: N.wave ?? 'triangle', gain: (N.gain ?? 0.36) * K.gain, spread: N.spread ?? 4, formant: N.formant ?? 0.8 });
      line.id = spec.lineIds?.[key] ?? o?.id;
      narration.push(line);
      steps.at(-1).talk = { chars: text.length, seconds: line.end - line.start };
      subtitles.push({ t0: t, t1: line.end + 0.45, end: line.end, text, speaker: N.label ?? null, color: N.labelColor ?? '#ffd98a', italic: true, textColor: N.color ?? '#fff3d6' });
      dur = Math.max(dur, line.end - t + 0.3);
    }

    // ── Elden ele, masadan ve yerden: eşya hep bir elin içinde ya da bir yerin üstündedir (değme anı act.tc; yer ve uzanış contactOf) ──
    const lies = (k) => !A[k].attach.at(-1)?.to && A[k].vis.at(-1)[1] === 1, near = (a, k) => Math.hypot(A[k].pos[0] - a.pos[0], A[k].pos[1] - a.pos[1]), sits = (a) => a.sits.at(-1)?.[1] === 1;
    const armOf = (a) => (a.spec.kind === 'person' ? (sits(a) ? 0.30 : 0.25) * (a.seatDims ??= personSeat(a.spec)).H : a.shape ? a.shape.nose * 1.05 : 0.72 * (a.spec.scale ?? 1)), low = !['home'].includes(typeof spec.set === 'string' ? spec.set : spec.set?.preset), handTime = (far = 0) => (low ? [0.75 + far, 1.65 + far * 1.7] : [0.6 + far, 1.35 + far * 1.7]); // odada masa vardır: yere çökmeye göre kısadır
    const full = (m, prop) => { const h = A[m].holds.at(-1)?.[1]; return h && h !== prop && A[h]?.attach.at(-1)?.to === m ? h : null; }, free = (m, prop, msg) => { const h = full(m, prop); if (!h) return; flaws.push({ step: si, who: m, prop, held: h, text: placed(si, msg(h)) }); A[m].holds.push([t, null]); A[h].attach.push({ t, to: null, at: [...A[m].pos] }); A[h].pos = [...A[m].pos]; } /* derleme sürer: eskisi bırakılmış sayılır, yanlış sonunda bildirilir */, hands = (m, prop) => free(m, prop, (h) => `${m} already holds "${h}" when "${prop}" comes: a character holds one prop at a time. Let them put it down first: "${m}": ["put", "${h}"]`); // uyarıyla geçilince alan kişi elindeki eşyayı uzatıyor, sonra iki eşyayı birden tutuyordu
    const farOf = (a, at) => (a.spec.kind === 'person' && !sits(a) ? clamp((Math.hypot(at[0] - a.pos[0], at[1] - a.pos[1]) - 0.75) / 2, 0, 0.6) : 0); // uzaktaki eşyaya yürünür: adımlar koşturmasın
    // Ağzıyla bir şeye uzanan gerçekçi hayvan (yeme, içme, yerden alma, bırakma) oraya dönmeden başını indirmez: baş önce inerse ağız şeyin yanına iner, gövde dönerken oraya süpürülür.
    // mouthTurn: dönüşün t'den sonra süreceği zaman (0: zaten ona bakar). Yürüyüşü yeni bitiren hayvan, yürüdüğü yönden duruşuna ve duruşundan yiyeceğe aynı anda döner; ikisinin geç biteni alınır.
    // mouthBy: dönüşün bitmiş olacağı an. Değme anı kısaysa (adımın süresi yazılmışsa) dönüş o ana sığacak kadar hızlanır (standing, walkWeight).
    const mouthTurn = (a, at, t) => {
      if (!a.shape || !isBeast(a.spec)) return 0;
      const m = a.moves.at(-1), f = a.faces.filter((f) => !f.walk && !(f.open && f.t > t - 0.5)).at(-1), to = Math.atan2(at[0] - a.pos[0], at[1] - a.pos[1]), q = f?.kind === 'actor' ? A[f.value]?.pos : f?.kind === 'point' ? f.value : null, yaw = q ? Math.atan2(q[0] - a.pos[0], q[1] - a.pos[1]) : f?.kind === 'angle' ? f.value : 0, d = wrap(to - yaw), e = m && m.then == null && t - m.t1 < 1.2 ? wrap(to - Math.atan2(m.to[0] - m.from[0], m.to[1] - m.from[1])) : 0;
      return Math.max(Math.abs(d) < 0.5 ? 0 : quadTurn(a, d), Math.abs(e) < 0.5 ? 0 : m.t1 - t + quadBack(a, e));
    };
    const mouthBy = (a, tc) => { if (!a.shape || !isBeast(a.spec)) return; a.faces.at(-1).by = tc; const m = a.moves.at(-1); if (m && m.then == null) m.by ??= tc; };
    const pickUp = (n, prop, mode, t0 = t, lead = t0 - t) => { const t = t0; // t0: uzaktaki eşyaya yüründüyse varış anı (walkUp); lead: yürüyüşün süresi
      if (A[prop].inside != null && !doorOpen[A[prop].inside]) fail(si, `"${prop}" is in the fridge and the fridge is closed; open it first: "${n}": ["open", "fridge"]`);
      A[prop].inside = null; const a = A[n], at = A[prop].pos, [h0, l0] = handTime(farOf(a, at)), tc = Math.max(h0, mouthTurn(a, at, t)), len = l0 + tc - h0, act = { t0: t, t1: t + len, type: 'pick', at, tc: t + tc, prop };
      a.acts.push(act); a.faces.push({ t, ...faceEvent(at), auto: 'hands' }); mouthBy(a, t + tc); looks.push({ who: n, t, step: si, to: at });
      A[prop].attach.push({ t: t + tc, to: n, carry: mode === 'carry', act, ...(a.spec.kind === 'person' ? { glide: HAND_GLIDE } : isToon(a) && !sits(a) ? { glide: TOON_LIFT } /* eller eşyaya değer (toonPick): hoplamadan, doğrulan gövdeyle kalkar */ : { arc: 0.12 }) }); a.holds.push([t + tc, prop, mode]); sfx.push({ t: t + tc, type: 'pop' }); dur = Math.max(dur, lead + len);
    };
    const handOver = (from, to, prop, t0 = t) => { const wait = t0 - t; { const t = t0; // t0: önce geri çekildiyse uzatmanın başladığı an (bkz. handRoom)
      hands(to, prop);
      // Uzat (0,5 sn) → eşya karşıdakinin eline geçer. İkisi de birbirine sokulur (bkz. approach); biri oturuyorsa yolun tamamını öteki yürür ve süre uzar.
      const a = A[from], b = A[to], person = a.spec.kind === 'person' || b.spec.kind === 'person', movers = (sits(a) ? 0 : 1) + (sits(b) ? 0 : 1), d = Math.hypot(b.pos[0] - a.pos[0], b.pos[1] - a.pos[1]), lag0 = person && movers ? clamp(((d - armOf(a) - armOf(b)) / movers - 0.5) / 1.5, 0, 0.8) + (!a.shape !== !b.shape ? clamp((armOf(a) + armOf(b) - d - 0.3) / 1.5, 0, 0.5) /* geri çekilecek yolun süresi */ : 0) : 0, turn = person ? Math.max(mouthTurn(a, b.pos, t), mouthTurn(b, a.pos, t)) : 0 /* gövdesi dönmeden hayvanın ağzı uzatılan ele gelmez */, lag = Math.max(lag0, clamp(turn - 0.5, 0, 1)), tc = t + 0.5 + lag;
      a.acts.push({ t0: t, t1: t + 1.0 + lag + lag0, type: 'give', with: to, tc, lag: lag0, prop }); b.acts.push({ t0: t, t1: t + 1.1 + lag + lag0, type: 'take', with: from, tc, lag: lag0, prop });
      if (!a.isProp) { a.faces.push({ t, ...faceEvent(to), auto: 'mate' }); b.faces.push({ t, ...faceEvent(from), auto: 'mate' }); looks.push({ who: from, t, step: si, to }, { who: to, t, step: si, to: from }); }
      A[prop].attach.push({ t: tc, to, ...(a.spec.kind === 'person' && b.spec.kind === 'person' && { glide: HAND_GLIDE, turn: true }) }); a.holds.push([tc, null]); b.holds.push([tc, prop]);
      sfx.push({ t: tc, type: 'pop' }); dur = Math.max(dur, wait + 1.1 + lag + lag0);
    } };
    const tails = []; // peşinden gidenler: liderin bu adımdaki yürüyüşleri derlendikten sonra kurulur
    for (const n of names) {
      if (!(n in step) && !A[n].follow) continue; // peşinden giden, adımda adı geçmese de liderle yürür
      const a = A[n];
      /** Yürüyüş: a.pos'tan arg.to'ya, t anında başlar. Döner: yürüyüşün kaydı (len: süresi). */
      const stroll = (arg, run, t, lead = 0) => { // lead: yürüyüşten önce dönmeye ayrılan süre (oturaktan kalkarken)
        const to = arg.to, d = Math.hypot(to[0] - a.pos[0], to[1] - a.pos[1]);
        if (a.shape && isBeast(a.spec)) lead = Math.max(lead, Math.min(TURN_LEAD * turnSlow(a), Math.max(TURN_LEAD, t - Math.max(a.acts.at(-1)?.t1 ?? -1e9, (a.moves.at(-1)?.t1 ?? -1e9) + TURN_BACK) /* önceki eylem ve yürüyüşten sonraki dönüş bitmeden başlamaz */))); // uzun gövdeli hayvan (inek, ayı) dönmeye daha erken başlar: aynı açıyı aynı sürede dönerse arka ayakları bir karede uzun yol alır
        // İnsanın hızı bacak boyuna ve yaşına göredir (bkz. personLeg) ve en hızlı anındaki hızdır: hızlanma, yavaşlama ve koşu hazırlığı süreye eklenir, yoksa kısa yolda acele eder.
        const far = Math.max(d, spec.detour?.[`${n}:${a.moves.length}`] ?? 0) /* dolanan yolun gerçek uzunluğu (bkz. compileScript) */, cruise = far / (1 + ((a.leg?.tempo ?? 1) - 1) * smoothstep(2.5, 4, far)) /* kişinin temposu; birkaç adımlık yolda herkes aynı */ / (run ? a.leg?.fast ?? (a.leg?.speed ?? WALK_SPEED) * 2 : a.leg?.speed ?? WALK_SPEED), own = a.spec.kind === 'person' && a.leg ? (cruise + 0.3 >= 0.79 ? cruise + 0.3 : cruise / 0.62) * (run ? 1.07 : 1) : cruise;
        const near = !run && a.leg && !a.leg.quad && a.spec.kind !== 'person' ? 0.34 * (1 - smoothstep(1.2, 2.8, far / (a.spec.scale ?? 1))) : 0; // çizgi karakter de birkaç adımlık yolda hızlanıp durmaya pay ister: bir birimi 0,66 saniyede alınca gövde, kol ve kulak bir karede boyun onda biri kadar gidiyordu
        let len = arg.for ?? Math.max(0.4, own) + near;
        // Ağır tarzlar (üzgün, yorgun) kısa adım atar; adım sıklığı da düşer (dakikada 100–110 adım). Süre olağan hızdan çıkınca kısa adımlar dakikada 185'i buluyor, üzgün kişi koşturuyordu.
        if (a.spec.kind === 'person' && a.leg && !run && arg.for == null) { const gn = arg.gait ?? moodGait(a.moods.at(-1)[1], false), cad = SLOW_CADENCE[gn]; if (cad) { const st = planStride(far, GAITS[gn], a.leg, a.leg.scale).steps; if (st > 1 && st / Math.max(0.2, len - 0.3) > cad) len = st / cad + 0.3; } }
        // Kendiliğinden yaklaşan dört ayaklı (kaba, kemiğe: bkz. walkUp) kısa yolda tam hızına çıkamaz: hızlanması ve durması da süre alır (ivme en çok QUAD_ACC). Yoksa bir buçuk metreyi
        // tek dörtnal adımıyla alır, pati bir karede yarım metre gider. Süre uzayınca yürüyüş biçimi de hıza göre kendiliğinden yürüyüşe ya da tırısa iner.
        if (arg.ease && a.leg?.quad && arg.for == null) { const v = far / cruise; len = Math.max(len, far >= (v * v) / QUAD_ACC ? cruise + v / QUAD_ACC : 2 * Math.sqrt(far / QUAD_ACC)); { const f = a.faces.at(-1), at = f?.kind === 'point' ? f.value : f?.kind === 'actor' ? A[f.value]?.pos : null, yaw0 = at ? Math.atan2(at[0] - a.pos[0], at[1] - a.pos[1]) : f?.kind === 'angle' ? f.value : null, turn = yaw0 == null ? 0 : Math.abs(wrap(Math.atan2(to[0] - a.pos[0], to[1] - a.pos[1]) - yaw0)), pivot = turn < 0.12 ? 0 : clamp((0.14 + 0.2 * turn) * (a.shape && isBeast(a.spec) ? turnSlow(a) : 1) - TURN_LEAD, 0, 0.5); /* yola çıkmadan önceki dönüş yürüyüşün süresinden yer (bkz. planWalks: pivot): o pay süreye eklenir */ for (let k = 0; k < 2; k++) { const qg = quadGaitFor(d / len, a.leg.len * a.leg.scale, run), Q = QUAD_GAITS[qg], cyc = planStride(d, Q, { ...a.leg, duty: Q.duty }, a.leg.scale).turns / (2 * Math.PI), cap = qg === 'gallop' ? 4 : qg === 'trot' ? 3 : 2.1; if (cyc / (len - pivot) > cap) len = cyc / cap + pivot; } } /* adım boyu türün kendi yürüyüşündeki kadar kalır; sıklık sakin bir yürüyüşünkini (saniyede iki döngü) aşıyorsa süre uzar, adımlar kısalıp sıklaşmaz */ }
        // Tarzı ruh hâlinden gelen yürüyüş, yazılan süreye yürüyerek yetişemiyorsa koşuya döner (korkan çocuk sinerek değil koşarak yetişir). Yazarın seçtiği tarz değişmez.
        if (!run && arg.for != null && arg.gait == null && a.leg && !a.leg.quad && planStride(far, GAITS[moodGait(a.moods.at(-1)[1], false)], a.leg, a.leg.scale).steps / len > CADENCE.walk * (a.spec.kind === 'person' ? 1.02 : 1.25) /* insanın adımı %23 uzadı (bkz. personLeg): aynı hızda koşmaya geçsin diye sınır o kadar iner */) run = true;
        // Küçük hayvan (fare) insan hızında koşamaz: adımı bacağı kadardır, saniyede atabileceği adım sınırlıdır. Süre adım sıklığına göre uzar: çok sayıda kısa, hızlı adım; ayak kaymaz.
        if (a.leg?.quad && (arg.for == null || arg.tail)) for (let k = 0; k < 2; k++) { const qg = quadGaitFor(d / len, a.leg.len * a.leg.scale, run), Q = QUAD_GAITS[qg], cyc = planStride(d, Q, { ...a.leg, duty: Q.duty }, a.leg.scale).turns / (2 * Math.PI), cap = qg === 'gallop' ? 5.5 : qg === 'trot' ? 4.5 : 3.2; if (cyc / len > cap) len = cyc / cap; }
        // Yol alma: yavaş başlar, yavaş durur (hızlanma ve yavaşlama en çok 0,3 sn). Koşudan önce kısa bir hazırlık vardır (geri çekilir, sonra fırlar).
        // Yolun kendisi (dönüş, yay, engel çevresi) bütün senaryo derlenince planWalks içinde çıkar; süre düz mesafeden gelir ve değişmez.
        // Çizgi karakter: süresi yazılmamış kısa yürüyüş, adımlarını atabileceği sıklıkta atacak kadar sürer (bkz. CADENCE). Yoksa adım sayısı azalır, tek uzun adımda yerdeki ayak kayar.
        if (arg.for == null && a.leg && !a.leg.quad && a.spec.kind !== 'person') { const G = GAITS[arg.gait ?? moodGait(a.moods.at(-1)[1], run)]; if (G) { const st = planStride(far, G, a.leg, a.leg.scale).steps, cap = G.duty < 0.4 ? CADENCE.run : CADENCE.walk; if (st > 1 && st / len > cap) len = st / cap + 1e-3; } }
        const wind = run && a.leg ? Math.min(0.16, len * 0.2) / len : 0;
        const m = { t0: t, t1: t + len, from: [...a.pos], to: [...to], goal: [...to], step: si, dist: d, timed: far, fixed: arg.for != null, run, ramp: Math.min(a.spec.kind === 'person' && !run ? (a.spec.age === 'elder' ? 0.62 : a.spec.age === 'child' || a.spec.age === 'toddler' ? 0.42 : 0.52) /* insan bir adımda tam hıza çıkmaz, bir adımda durmaz: hızlanması ve yavaşlaması yarım saniyeyi bulur (yaşlı ağır, çocuk çevik) */ : 0.3, len * 0.38) / len, hold: wind, wind, in: Math.min(0.2, len * 0.3), out: Math.min(0.24, len * 0.3), dir: Math.atan2(to[0] - a.pos[0], to[1] - a.pos[1]) };
        // Adım: mesafe tam sayıda adıma bölünür, faz mesafeyle orantılıdır; yerdeki ayak kaymaz. Tarz `gait` ile seçilir ya da ruh halinden çıkar.
        if (a.leg?.quad) {
          const qg = quadGaitFor(d / len, a.leg.len * a.leg.scale, run), Q = QUAD_GAITS[qg];
          Object.assign(m, quadStride(d, len, qg, a.leg), { quadGait: qg, gait: arg.gait ?? moodGait(a.moods.at(-1)[1], run) });
        } else if (a.leg) {
          m.gait = arg.gait ?? moodGait(a.moods.at(-1)[1], run);
          Object.assign(m, bipedStride(d, len, m.gait, a.leg));
        } else { m.turns = d * STRIDE; m.steps = Math.max(1, Math.round((d * STRIDE) / Math.PI)); m.ramp = 0; m.hold = m.wind = 0; m.legacy = true; }
        { const pm = a.moves.at(-1); if (pm && Math.hypot(pm.goal[0] - a.pos[0], pm.goal[1] - a.pos[1]) < 1e-6) m.after = pm; } // önceki yürüyüşün bittiği yerden başlar: o yer sonradan taşınırsa (kapı, buzdolabı: bindDoors) başlangıç da taşınır
        m.base = t; m.type = 'walk'; if (!m.tail && !run && len > 0.9) m.t0 += echo(n, 'moves', 'walk', t);
        a.moves.push(m);
        // Yön: oyuncu yola çıkmadan hemen önce dönmeye başlar ve gittiği yere tam döner; yan yan yürümez. Art arda yürüyüşlerde arada kameraya dönmez.
        if (lead > TURN_LEAD) m.lead = lead; a.faces.push({ t: Math.max(start, t - Math.max(TURN_LEAD, lead), a.faces.at(-1)?.t ?? start), kind: 'angle', value: m.dir, body: 1, walk: true });
        // Yürüyüş bitince oyuncu `then` hedefine, yoksa birazdan konuşacağı kişiye (bkz. planEnds), o da yoksa kameraya döner: yüz hep okunur kalsın.
        a.faces.push((m.end = { t: Math.max(t + len - 0.06, a.faces.at(-1).t), ...faceEvent(arg.then), open: arg.then == null }));
        if (arg.then != null) looks.push({ who: n, t: t + len - 0.2, step: si, to: lookTarget(arg.then) });
        a.pos = [...to]; m.len = len; if (arg.then != null) m.then = arg.then;
        return m;
      };
      /** Hayvanla eşya alıp veren iki ayaklı onun burnunun dibindeyse önce geri çekilip yer açar ve orada kalır: yoksa eli, hayvan başını ona çevirince başının içinde kalıyordu. Döner: uzatmanın başladığı an. */
      const handRoom = (o) => {
        const b = A[o]; if (!b.shape || a.shape || a.isProp || !a.leg || a.leg.quad || sits(a) || a.spec.actor) return t;
        const dx = a.pos[0] - b.pos[0], dz = a.pos[1] - b.pos[1], d = Math.hypot(dx, dz), want = armOf(a) + armOf(b); if (d < 1e-3 || d > want - 0.3) return t;
        a.faces.push({ t: Math.max(t, a.faces.at(-1)?.t ?? t), ...faceEvent(o) }); const m = stroll({ to: [b.pos[0] + (dx / d) * want, b.pos[1] + (dz / d) * want], then: o }, false, t + 0.34); m.backs = true; /* yüzü hayvana dönük, geri geri */ return m.t1 + 0.05;
      };
      /**
       * Uzaktaki yere (alınacak eşya, konacak nokta) önce yürünür: gerçek bir yürüyüş, adımları planlanır ve oyuncu orada kalır. Uzanırken
       * atılan iki küçük adım (approach) kısa mesafe içindir: uzadıkça basan ayak kayar, 1,6 birimden ötesine de el yetmez. Döner: varış anı.
       */
      const walkUp = (at, t, slack = null) => {
        if (a.isProp || !a.leg || sits(a) || ['model', 'cutout'].includes(a.spec.kind) || a.spec.actor) return t;
        const d = Math.hypot(at[0] - a.pos[0], at[1] - a.pos[1]), person = a.spec.kind === 'person', want = person ? 0.24 * (a.seatDims ??= personSeat(a.spec)).H : a.shape ? a.shape.nose : 0.7 * (a.spec.scale ?? 1);
        if (d - want < (slack ?? (person ? 0.3 : 0.9))) return t;
        const k = (d - want) / d, m = stroll({ to: [lerp(a.pos[0], at[0], k), lerp(a.pos[1], at[1], k)], then: [...at], ease: true }, false, t + TURN_LEAD); // önce döner, sonra yürür: adımın ilk karesinde dönerken adım atmaz
        m.auto = [...at]; // yazarın yazmadığı yaklaşma: varacağı yer mobilyayı yerinden etmez (bkz. footprint), mobilya oradaysa sessizce önünde durur
        return m.t1 + 0.12;
      };
      cur = { n }; for (const raw of n in step ? actionsOf(step[n], (m) => fail(si, `${n}: ${m}`)) : []) {
      cur = { n, raw };
      const [type, arg] = Array.isArray(raw) ? raw : [raw, undefined];
      if (ACTIONS.has(type) && (Array.isArray(arg) ? ACTIONS.has(arg[0]) : typeof arg === 'string' && ACTIONS.has(arg) && PLAIN.has(type))) fail(si, `${n}: write several actions as a list of lists: [["${type}"], ${JSON.stringify(arg)}] (one timed action per step)`);
      if (!ACTIONS.has(type)) fail(si, `unknown action "${type}" for ${n} (known: ${[...ACTIONS].join(', ')})`);
      const addr = SAYS.has(type) && arg?.to != null ? arg.to : null; // say'in muhatabı: oyuncu adı ya da 'camera'
      for (const ref of [['hold', 'carry', 'drop', 'take', 'pick', 'put', 'drink'].includes(type) && typeof arg !== 'object' ? arg : null, arg?.prop, type === 'take' ? arg?.from : null, arg?.to && !Array.isArray(arg.to) && addr !== 'camera' && typeof addr !== 'number' ? arg.to : null, type === 'hug' ? arg : null]) if (ref != null && !A[ref]) fail(si, `"${ref}" is not in the cast`);
      const toward = type === 'look' || type === 'point' ? arg : type === 'walk' || type === 'run' ? arg?.then : null;
      if (typeof toward === 'string' && toward !== 'camera' && !A[toward]) fail(si, `unknown name "${toward}" for ${n} to look at (known: ${names.join(', ')}, camera)`);
      if (A[n].out != null && !['door', 'say', 'whisper', 'mood'].includes(type)) fail(si, `${n} went out of the door and cannot ${type} out there; bring ${n} back first with ["door", "enter"]`); // dışarıdaki oyuncu görünmez: yalnız sesi duyulur
      if (type === 'hug' && typeof arg !== 'string') fail(si, `hug needs who to hug: ["hug", "<name>"]`);
      if (type === 'follow' || type === 'pat') { // kim: oyuncu adı; kendisi ve eşya olmaz
        const who = typeof arg === 'string' ? arg : arg?.who, keys = type === 'follow' ? ['who', 'side', 'gap'] : ['who', 'for'], people = names.filter((x) => !A[x].isProp && x !== n);
        if (typeof who !== 'string') fail(si, `${type} needs who: ["${type}", "<name>"] or { ${keys.join(', ')} }`);
        if (arg && typeof arg === 'object') for (const k of Object.keys(arg)) if (!keys.includes(k)) fail(si, `${type}: unknown option "${k}" (known: ${keys.join(', ')})`);
        if (who === n) fail(si, `${n} cannot ${type} themselves; name another cast member (${people.join(', ') || 'there is nobody else in the cast'})`);
        if (!A[who]) fail(si, `unknown name "${who}" for ${n} to ${type} (known: ${people.join(', ')})`);
        if (A[who].isProp) fail(si, `${n} cannot ${type} "${who}" (a ${A[who].spec.kind}): ${type === 'follow' ? 'a prop does not walk. Follow a character' : 'pat a character, not a prop'} (${people.join(', ')})`);
        if (a.isProp) fail(si, `"${n}" is a prop (a ${a.spec.kind}) and cannot ${type}`);
        if (type === 'follow') {
          if (arg?.side != null && !FOLLOW_SIDES.includes(arg.side)) fail(si, `unknown side "${arg.side}" for ${n} to follow on (known: ${FOLLOW_SIDES.join(', ')})`);
          if (arg?.gap != null && !(arg.gap >= 0.2 && arg.gap <= 4)) fail(si, `follow: "gap" must be a number from 0.2 to 4 (units between the two)`);
          for (let q = who, k = 0; A[q]?.follow && k < names.length; k++) { q = A[q].follow.who; if (q === n) fail(si, `${n} and ${who} cannot follow each other; one of them has to lead`); }
        } else {
          if (a.leg?.quad || ['model', 'cutout'].includes(a.spec.kind)) fail(si, `${n} (a ${a.spec.kind}) has no hand to pat with; "pat" is for a person or a two-legged character. For an animal use "hug"`);
          if (arg?.for != null && !(arg.for > 0)) fail(si, `pat: "for" must be a number of seconds above 0`);
          const h = full(n, null); if (h) fail(si, `${n} holds "${h}"; put it down before patting: "${n}": ["put", "${h}"]`);
        }
      }
      if (a.follow && !FOLLOW_KEEPS.has(type) && !CRIES[type]) a.follow = null; // peşinden gitme, oyuncunun kendi bir sonraki eylemine kadar sürer
      if (type === 'throw' && (typeof arg?.to !== 'string' || typeof arg?.prop !== 'string')) fail(si, 'throw needs { prop: "<prop name>", to: "<who catches it>" }');
      const feel = type === 'mood' && arg && typeof arg === 'object' ? arg : { mood: arg }; // { mood, amount }: insanda ruh halinin şiddeti
      if (type === 'mood' && feel.amount != null && !(feel.amount >= 0 && feel.amount <= 1.5)) fail(si, `mood: "amount" must be a number from 0 to 1.5`);
      if (type === 'mood' && A[n].spec.kind !== 'model' && !MOOD_NAMES.includes(feel.mood)) fail(si, `unknown mood "${feel.mood}" for ${n} (known: ${MOOD_NAMES.join(', ')})`);
      if ((type === 'walk' || type === 'run') && !Array.isArray(arg?.to)) fail(si, `${type} needs { to: [x, z] }`);
      if (SAYS.has(type) && typeof arg !== 'string' && typeof arg?.text !== 'string') fail(si, `${type} needs the line as text, or { text, to }`);
      if ((type === 'walk' || type === 'run') && arg.gait != null && !GAIT_NAMES.includes(arg.gait)) fail(si, `unknown gait "${arg.gait}" for ${n} (known: ${GAIT_NAMES.join(', ')})`);
      if (SAYS.has(type) && arg?.face != null && typeof arg.face !== 'boolean') fail(si, `${type}: "face" must be true or false`);
      if (type === 'sit' && arg != null) {
        const on = typeof arg === 'string' ? arg : arg.on;
        if (a.spec.kind !== 'person') fail(si, `"sit" takes a seat only for a person; ${n} sits on the ground: "${n}": "sit"`);
        if (!SEAT_WORDS.includes(on) && A[on]?.spec.kind !== 'gift') fail(si, `unknown seat "${on}" for ${n} (known: ${SEAT_WORDS.join(', ')}, or a "gift" from the cast)`);
      }
      if (addr === n) fail(si, `${n} cannot say a line to themselves; use "camera" or another cast member`);
      if (SAYS.has(type)) {
        const text = typeof arg === 'string' ? arg : arg.text, hush = type === 'whisper' ? 0.45 : 1; // fısıltı: aynı süre, alçak ses
        const v = a.spec.voice ?? {}, o = typeof arg === 'object' ? arg : null, key = lineKey(n, text, o?.id), rec = spec.voiceBank?.[key], av = animalVoice(a.spec); // hayvanların tınısı türüne göre
        const K = takeOf(null, o, `Screenplay${spec.sceneLabel ?? ''}, step ${si + 1}: ${type}`), R = takeOf(v.recording, o, `Screenplay: voice.recording of ${n}`); // K: sentetik sese de uygulanır · R: karakterin kayıt ayarıyla birlikte
        const line = rec ? recorded(text, { at: t + 0.1, duration: rec.duration, env: rec.env, lead: rec.lead, file: rec.url, pitch: R.pitch, tempo: R.tempo, gain: (v.level ?? 1) * hush * R.gain }) : speech(text, { at: t + 0.08, pitch: (v.pitch ?? (av ? av.pitch * av.k : a.spec.kind === 'robot' ? 250 : 460)) * Math.pow(2, K.pitch / 12), rate: (v.rate ?? 12) * K.tempo, wave: v.wave ?? av?.wave ?? (a.spec.kind === 'robot' ? 'square' : 'triangle'), gain: (v.gain ?? av?.gain ?? (a.spec.kind === 'robot' ? 0.13 : 0.22)) * hush * K.gain, ...(v.spread != null && { spread: v.spread }), formant: v.formant ?? av?.formant ?? 1 });
        line.id = spec.lineIds?.[key] ?? o?.id;
        a.lines.push(line);
        line.track = visemeTrack(text); // dudak izi: yazıdan ağız biçimleri (bkz. motion.js)
        talks.push({ who: n, t0: t, t1: line.end, to: addr, face: arg?.face, step: si, line, whisper: type === 'whisper' });
        if (!(steps.at(-1).talk?.chars > text.length)) steps.at(-1).talk = { chars: text.length, seconds: line.end - line.start };
        subtitles.push({ t0: t, t1: line.end + 0.45, end: line.end, text, speaker: a.spec.label ?? n.toUpperCase(), color: a.spec.labelColor ?? tagColor(a.spec.color) });
        dur = Math.max(dur, line.end - t + 0.3);
      } else if (type === 'follow') {
        // Peşinden gitme: bu adımdan başlayarak liderin her yürüyüşüne eşlik eder (aşağıda tails). Süresi liderin yürüyüşüdür; kendi süresi yoktur.
        const o = typeof arg === 'string' ? { who: arg } : arg;
        a.follow = { who: o.who, side: o.side ?? null, gap: o.gap ?? null }; follows.push({ n, who: o.who, si });
        looks.push({ who: n, t, step: si, to: o.who });
      } else if (type === 'pat') {
        // Okşama: elin yeteceği yere yürür (uzaksa), eğilir ya da çömelir, el başa (sırta, omuza) iner, iki üç kez sıvazlar (bkz. patPlace, patTo).
        // Okşananın tepkisi için kanca: A[who].pats = [{ t0: elin değdiği an, t1: kalktığı an, by }] → poz: p.patted (bkz. poseBase).
        const o = typeof arg === 'string' ? { who: arg } : arg, b = A[o.who], hOf = (x) => (x.spec.kind === 'person' ? (x.seatDims ??= personSeat(x.spec)).H : 2 * (x.spec.scale ?? 1)), last = b.faces.at(-1);
        const yaw = !last || last.kind === 'angle' ? last?.value ?? 0 : last.kind === 'actor' && A[last.value] ? Math.atan2(A[last.value].pos[0] - b.pos[0], A[last.value].pos[1] - b.pos[1]) : last.kind === 'point' ? Math.atan2(last.value[0] - b.pos[0], last.value[1] - b.pos[1]) : 0; // okşananın o anki yönü (yaklaşık: kesin yön pozda ölçülür)
        const lying = b.shape && b.acts.some((x) => x.type === 'sleep' && x.t0 < t + 2 && x.t1 > t + 0.5); // yatan hayvan: başı yerde, öndedir (kesin yeri kurulumda ölçülür); okşayan başının ötesine yürür
        const bows = !lying && a.spec.kind === 'person' && b.shape && isBeast(b.spec) && hOf(b) * 0.96 > 0.80 * hOf(a) && hOf(b) > 1.25, /* uzun boyunlu iri hayvan (inek, geyik), başı okşayanın yüzünde ya da yukarısındaysa boynunu ona indirir */ hB = bows ? 0.78 * hOf(a) : hOf(b); const P = patPlace(a, b, b.pos, yaw, a.pos, hOf(a), hB, lying ? { f: b.shape.head * 0.9, s: 0, u: 0.12 * hOf(a) } : null); let t0 = t;
        if (!sits(a) && a.leg && Math.hypot(P.sx - a.pos[0], P.sz - a.pos[1]) > 0.45) { const m = stroll({ to: [P.sx, P.sz], then: [P.fx, P.fz] }, false, t + TURN_LEAD); m.pal = o.who; m.way = P.way; t0 = m.t1 + 0.1; } // kalan yarım adımı sokulma tamamlar (bkz. closing)
        if (sits(a) && Math.hypot(P.x - a.pos[0], P.z - a.pos[1]) > (a.spec.kind === 'person' ? 0.5 * hOf(a) : 0.8 * (a.spec.scale ?? 1))) fail(si, `pat: ${n} sits too far from ${o.who} to reach. Stand up first ("${n}": "stand"), or bring ${o.who} closer`);
        const hold = Math.max(1.3, o.for ?? 0), act = { t0, t1: t0 + 0.7 + hold + 0.8, type: 'pat', with: o.who, tc: t0 + 0.7, tl: t0 + 0.7 + hold, n: clamp(Math.round(hold / 0.6), 2, 5) };
        a.acts.push(act); (b.pats ??= []).push({ t0: act.tc, t1: act.tl, by: n, ...(P.way[3] && { eye: true }), ...(bows && { bow: 0.75 * hOf(a) }) });
        a.faces.push({ t: Math.max(t0, a.faces.at(-1)?.t ?? t0), ...faceEvent([P.fx, P.fz]), ...(isToon(a) && { body: 1 }) }); /* çizgi karakter: hedef sağ omzunun önünde kalsın diye gövdesi tam o yöne döner */ looks.push({ who: n, t: t0, step: si, to: o.who });
        dur = Math.max(dur, act.t1 - t);
      } else if (type === 'walk' || type === 'run') {
        // Oturan biri "stand" yazılmadan yürürse önce kalkar: oturur hâlde kaymasın.
        const up = a.sits.at(-1)?.[1] === 1 ? SIT[a.spec.kind === 'person' ? 'person' : 'other'].stand : 0; if (up) a.sits.push([t, 0, null]);
        dur = Math.max(dur, up + stroll(arg, type === 'run', t + up, up * 0.6).len); // kalkan kişi kalkarken döner: dönüş, yürüyüşün süresinden yemez
      } else if (type === 'door' || type === 'open' || type === 'close') {
        const cold = type !== 'door', what = cold ? 'fridge' : 'door'; // open / close: buzdolabı
        if (cold) {
          if (arg === 'door') fail(si, `to ${type} a door write ["door", "${type}"]`);
          if (arg == null) fail(si, `${type} needs what to ${type}: ["${type}", "fridge"] (known: ${FRIDGE_WORDS.join(', ')})`);
          if (!FRIDGE_WORDS.includes(arg)) fail(si, `unknown thing to ${type} "${typeof arg === 'string' ? arg : JSON.stringify(arg).replace(/"/g, '')}" for ${n} (known: ${FRIDGE_WORDS.join(', ')})`);
          if (!fridges.length) fail(si, `${n} finds no fridge to ${type}: only these rooms of the "home" set have one: ${fridgeRooms().join(', ')}, e.g. "set": { "preset": "home", "room": "${fridgeRooms()[0]}" }`);
        }
        const o = cold ? { do: type } : typeof arg === 'string' ? { do: arg } : arg && typeof arg === 'object' && !Array.isArray(arg) ? arg : {};
        for (const k of Object.keys(o)) if (k !== 'do' && k !== 'which') fail(si, `door: unknown option "${k}" (known: do, which)`);
        if (!DOOR_WORDS.includes(o.do)) fail(si, `door needs what to do: ["door", "open"] (known: ${DOOR_WORDS.join(', ')})`);
        if (!cold && !doorList.length) fail(si, `${n} finds no door to ${o.do}: only the rooms of the "home" set have doors that open, e.g. "set": { "preset": "home", "room": "living" } (rooms with a door: ${doorRooms().join(', ')})`);
        const di = cold ? doorList.length : o.which == null ? 0 : doorList.findIndex((d) => d.name === o.which);
        if (di < 0) fail(si, `door: this room has no "${o.which}" door (it has: ${doorList.map((d) => d.name).join(', ')})`);
        if (a.isProp) fail(si, `${n} is a prop and cannot ${o.do} a ${what}`);
        if (sits(a)) fail(si, `${n} is sitting; add "stand" before the ${what}`);
        const paws = !!a.shape || (a.spec.kind === 'model' && !!a.spec.quad); // dört ayaklı: kola uzanamaz, yalnız açık kapıdan geçer
        if (paws && cold) fail(si, `${n} is an animal and cannot ${type} the fridge (no hand for the handle); let a person do it`);
        if (paws && (o.do === 'open' || o.do === 'close')) fail(si, `${n} is an animal and cannot ${o.do} a door (no hand for the handle); let a person do it, or start the scene with it open: "set": { …, "door": "open" }`);
        if (paws && !doorOpen[di]) fail(si, `${n} is an animal and the door is closed: an animal only goes through an open door. Let a person ["door", "open"] it first, or start the scene with it open: "set": { …, "door": "open" }`);
        const push = (to) => pushes(openable[di], to), P = doorSpots(openable[di]), was = doorOpen[di], ref = (obj, key, spot) => { obj[key] = [...P[spot]]; doorRefs.push({ obj, key, door: di, spot }); };
        let at = t;
        // Kanat: açılırken kolun tıkı başta, kapanırken çarpma sonda duyulur.
        const swing = (to, t0) => { if (doorOpen[di] === to) return; doorMoves.push({ door: di, t0, t1: t0 + DOOR_SWING, to }); doorOpen[di] = to; sfx.push(to ? { t: t0, type: what } : { t: t0 + DOOR_SWING - 0.1, type: 'shut', ...(cold && { gain: 0.45 }) }); };
        const go = (from, to, then) => { a.pos = [...P[from]]; const m = stroll({ to: [...P[to]], then: [...P[then]] }, false, at); m.door = di; ref(m, 'goal', to); ref(m, 'src', from); m.to = [...m.goal]; m.from = [...m.src]; ref(m.end, 'value', then); at += m.len; return m; };
        const near = (spot) => { if (Math.hypot(a.pos[0] - P[spot][0], a.pos[1] - P[spot][1]) > 0.3) { const m = stroll({ to: [...P[spot]], then: [...P.knob] }, false, at); m.door = di; ref(m, 'goal', spot); m.to = [...m.goal]; ref(m.end, 'value', 'knob'); at += m.len + 0.25; } }; // varınca kola döner, sonra uzanır
        // ts: kanadın dönmeye başladığı an (el o anda koldadır); back: açtıktan sonra eşikten yerine çekilme süresi (stay: eşikte kalır, oradan yürür)
        const hand = (to, stay) => { const f = { t: at, ...faceEvent(P.knob), body: 1, auto: 'door' }; ref(f, 'value', 'knob'); a.faces.push(f); const ts = at + (push(to) ? DOOR_REACH : cold ? FRIDGE_STEP : DOOR_STEP), back = push(to) && !stay ? DOOR_BACK : 0, free = cold && to ? FRIDGE_FREE : DOOR_FREE, t1 = ts + DOOR_SWING + free + back; a.acts.push({ t0: at, t1, type: 'door', arg: { to, door: di, ts, back, push: push(to), free } }); swing(to, ts); at = t1 + (stay ? 0 : 0.1); if (!to) a.faces.push({ t: at - 0.1, kind: 'angle', value: 0, body: 1 }); }; // kapattıktan sonra odaya döner
        if (o.do === 'open' || o.do === 'close') {
          const to = o.do === 'open' ? 1 : 0;
          if (a.out != null) fail(si, `${n} is outside the room and cannot ${o.do} the door from there; use ["door", "enter"]`);
          if (was === to) early.push(`step ${si + 1}: the ${what} is already ${to ? 'open' : 'closed'}; ${n} does nothing`); else { if (cold && to && full(n, null)) early.push(`step ${si + 1}: ${n} holds "${full(n, null)}" and opens the fridge without a hand; put it down first (closing with full hands is fine: a push of the shoulder)`); near(Math.hypot(a.pos[0] - P.in[0], a.pos[1] - P.in[1]) > 0.3 ? 'hold' : 'in'); hand(to); }
        } else if (o.do === 'exit') {
          if (a.out != null) fail(si, `${n} is already outside; use ["door", "enter"] to come back`);
          near('in'); if (!was) hand(1, true);
          go(was ? 'in' : 'sill', 'out', 'side'); if (!was) { swing(0, at - 0.15); at += DOOR_SWING - 0.15; } else { at += 0.2; go('out', 'side', 'side'); } // kapalı bulduysa ardından çeker: kapının arkasında görünmez
          a.vis.push([at, 0]); a.out = di;
        } else {
          if (a.out == null && (a.moves.length || a.acts.length || a.sits.length)) fail(si, `${n} is in the room; "enter" brings in somebody who is outside: make it their first action in the scene, or let them ["door", "exit"] first`);
          if (a.out == null) { ref(a, 'start', was ? 'side' : 'out'); if (a.vis.length === 1) a.vis[0][1] = 0; a.doorStart = true; } // sahneye dışarıda başlar
          a.vis.push([at + (was ? 0.4 : 0.04), 1]); // yeri değiştikten sonra görünür; açık kapıda ilk dönüşünü duvarın ardında yapar
          { const spot = was ? 'out' : 'in', f = { t: Math.max(start, a.faces.at(-1)?.t ?? start, at - 1), ...faceEvent(P[spot]), body: 1 }; ref(f, 'value', spot); a.faces.push(f); } // dışarıda beklerken gideceği yere dönüktür: görünür görünmez yerinde yarım tur dönmez, dönüş yürüyüşün süresinden yemez
          if (was) { go('side', 'out', 'in'); at += 0.2; } else { a.pos = [...P.out]; swing(1, at); at += DOOR_SWING * 0.7; }
          go('out', was ? 'past' : 'in', was ? 'past' : 'knob'); if (was) a.faces.push({ t: at, kind: 'angle', value: 0, body: 1 }); a.out = null;
          if (!was) { at += 0.25; hand(0); } // döner, kapıyı ardından kapatır
        }
        dur = Math.max(dur, at - t);
      } else if (type === 'look') { const q = t + echo(n, 'faces', 'look', t); a.faces.push({ t: q, ...faceEvent(arg), type: 'look', base: t }); looks.push({ who: n, t: q, step: si, to: lookTarget(arg) }); }
      else if (type === 'mood') a.moods.push([t, feel.mood, feel.amount]);
      else if (type === 'hide' || type === 'show') a.vis.push([t, type === 'show' ? 1 : 0]);
      else if (type === 'hold' || type === 'carry') {
        // hold: eşya öne uzatılmış ellerde durur. carry: iki kolla gövdeye yaslanır, yürürken kollar sallanmaz (dört ayaklılarda ikisi de aynıdır).
        if (typeof arg !== 'string') fail(si, `${type} needs the name of a prop: ["${type}", "<prop name>"]`);
        if (!A[arg].isProp) fail(si, `${n} cannot ${type} "${arg}": it is not a prop (props: ${names.filter((m) => A[m].isProp).join(', ') || 'none in the cast'})`);
        if (a.spec.kind === 'person' && lies(arg) && near(a, arg) < 1.9) pickUp(n, arg, type, walkUp(A[arg].pos, t)); // yanında duran eşya ele uçmaz: insan uzanır, kavrar, kaldırır
        else { A[arg].attach.push({ t, to: n, carry: type === 'carry' }); a.holds.push([t, arg, type]); sfx.push({ t, type: 'pop' }); dur = Math.max(dur, 0.5); }
      }
      else if (type === 'pick' || type === 'take' || type === 'put') {
        // pick: masadan ya da yerden alır. take: birinin elinden (değilse durduğu yerden) alır. put: önüne ya da `at` noktasına bırakır; masanın üstüne denk gelirse masaya.
        const o = typeof arg === 'string' ? { prop: arg } : arg ?? {}, prop = o.prop;
        if (typeof prop !== 'string') fail(si, `${type} needs the name of a prop: ["${type}", "<prop name>"]`);
        if (!A[prop].isProp) fail(si, `${n} cannot ${type} "${prop}": it is not a prop (props: ${names.filter((m) => A[m].isProp).join(', ')})`);
        const who = A[prop].attach.at(-1)?.to ?? null;
        if (type === 'put') {
          if (who !== n) fail(si, `${n} does not hold "${prop}"; add ["hold", "${prop}"] or ["pick", "${prop}"] before ["put", "${prop}"]`);
          if (o.at != null && !(Array.isArray(o.at) && o.at.length === 2 && o.at.every((v) => typeof v === 'number'))) fail(si, 'put: "at" must be [x, z]');
          const last = a.faces.at(-1), to = last?.kind === 'actor' ? A[last.value]?.pos : last?.kind === 'point' ? last.value : null, yaw = to ? Math.atan2(to[0] - a.pos[0], to[1] - a.pos[1]) : lastAngle(a), r = armOf(a), far = o.at && sits(a) ? Math.hypot(o.at[0] - a.pos[0], o.at[1] - a.pos[1]) : 0, max = r * 1.6, at = far > max ? [lerp(a.pos[0], o.at[0], max / far), lerp(a.pos[1], o.at[1], max / far)] : o.at ?? [a.pos[0] + Math.sin(yaw) * r, a.pos[1] + Math.cos(yaw) * r]; // oturan yürümez: kolunun yettiği yere koyar
          if (far > max) early.push(`step ${si + 1}: ${n} is sitting and cannot reach [${o.at.join(', ')}]; "${prop}" is put down ${(far - max).toFixed(1)} units nearer. Let them stand first, or choose a nearer place`);
          const t0 = o.at ? walkUp(at, t) : t, [h0, l0] = handTime(farOf(a, at)), tc = Math.max(h0, o.at ? mouthTurn(a, at, t0) : 0), len = l0 + tc - h0, act = { t0, t1: t0 + len, type: 'put', at, tc: t0 + tc, prop, auto: !o.at };
          a.acts.push(act); if (o.at) { a.faces.push({ t: Math.max(t0, a.faces.at(-1)?.t ?? t0), ...faceEvent(at), auto: 'hands' }); mouthBy(a, t0 + tc); looks.push({ who: n, t: t0, step: si, to: at }); }
          A[prop].attach.push({ t: t0 + tc, to: null, at, act, ...(sits(a) ? { fall: 0.3 } : { glide: a.shape ? 0.24 : a.spec.kind === 'person' ? HAND_GLIDE : 0.1 }) }); A[prop].pos = at; a.holds.push([t0 + tc, null]); sfx.push({ t: t0 + tc, type: 'step' }); dur = Math.max(dur, t0 - t + len);
        } else {
          if (o.from != null && who !== o.from) fail(si, `${o.from} does not hold "${prop}", so ${n} cannot take it from them`);
          if (who === n) fail(si, `${n} already holds "${prop}"`);
          free(n, prop, (h) => `${n} already holds "${h}"; put it down first: ["put", "${h}"]`);
          if (who && type === 'pick') fail(si, `${who} holds "${prop}"; use ["take", "${prop}"]`);
          if (who) handOver(who, n, prop, handRoom(who)); else pickUp(n, prop, 'hold', walkUp(A[prop].pos, t));
        }
      }
      else if (type === 'drop' && A[arg]) {
        // Yana ve biraz öne bırakılır: kamerayla oyuncunun arasına girmesin.
        // Dört ayaklı ağzındakini burnunun dibine koyar.
        const Q = a.shape, look = a.faces.at(-1), to = look?.kind === 'actor' ? A[look.value]?.pos : look?.kind === 'point' ? look.value : null;
        const yaw = Q && to ? Math.atan2(to[0] - a.pos[0], to[1] - a.pos[1]) : lastAngle(a), side = a.pos[0] > 0 ? -1 : 1, at = Q && CARRY_MODE[A[arg].spec.kind] === 'mouth' ? [a.pos[0] + Math.sin(yaw) * Q.nose * 0.95 + Math.cos(yaw) * Q.headR * 0.8 * side, a.pos[1] + Math.cos(yaw) * Q.nose * 0.95 - Math.sin(yaw) * Q.headR * 0.8 * side] : [a.pos[0] + Math.sin(yaw) * 0.35 + Math.cos(yaw) * 0.85 * side, a.pos[1] + Math.cos(yaw) * 0.35 - Math.sin(yaw) * 0.85 * side];
        A[arg].attach.push({ t, to: null, at, fall: 0.38 }); A[arg].pos = at; a.holds.push([t, null]); sfx.push({ t: t + 0.36, type: 'thud' }); dur = Math.max(dur, 0.6);
      } else if (type === 'throw') {
        // Kurulma (0,3 sn) → eşya yay çizerek uçar (0,7 sn) → karşıdaki yakalar.
        a.acts.push({ t0: t, t1: t + 0.8, type: 'throw', mate: arg.to });
        A[arg.prop].attach.push({ t: t + 0.3, to: arg.to, flight: 0.7, arc: arg.arc ?? 1.3 });
        a.holds.push([t + 0.3, null]); A[arg.to].holds.push([t + 0.85, arg.prop]);
        A[arg.to].acts.push({ t0: t + 0.6, t1: t + 1.1, type: 'catch', mate: n });
        sfx.push({ t: t + 0.3, type: 'whoosh', len: 0.6 }, { t: t + 1.0, type: 'pop' });
        dur = Math.max(dur, 1.3);
      } else if (type === 'sit' || type === 'stand') {
        // İnsan önce döner (yeni durduysa), sonra oturur ve yerleşir. Süre: SIT; `for` uzatır ya da kısaltır.
        const last = a.moves.at(-1), settle = a.spec.kind === 'person' && type === 'sit' && last && t - last.t1 < 0.35 && !(step.for < 1.2) ? 0.35 : 0;
        a.sits.push([t + settle, type === 'sit' ? 1 : 0, typeof arg === 'string' ? arg : arg?.on ?? null]); dur = Math.max(dur, SIT[a.spec.kind === 'person' ? 'person' : 'other'][type] + settle);
      }
      else if (type === 'give' && A[arg?.prop] && A[arg?.to]) {
        handOver(n, arg.to, arg.prop, handRoom(arg.to));
      }
      else if (type === 'sound' || CRIES[type]) {
        // Hayvan sesi: `sound` türün kendi sesini seçer (köpek havlar, inek möler…); adıyla da istenebilir: "bark", ["sound", "moo"].
        const av = animalVoice(a.spec), o = typeof arg === 'object' && arg ? arg : {};
        const name = type !== 'sound' ? type : (typeof arg === 'string' ? arg : o.name) ?? av?.cry ?? (a.spec.kind === 'bird' ? 'chirp' : null);
        if (!name) fail(si, `sound needs a name for a ${a.spec.kind ?? 'robot'}, e.g. ["sound", "squeak"] (known: ${Object.keys(CRIES).join(', ')})`);
        const K = CRIES[name];
        if (!K) fail(si, `unknown sound "${name}" for ${n} (known: ${Object.keys(CRIES).join(', ')})`);
        const times = typeof arg === 'number' ? arg : o.times;
        if (times != null && !(Number.isInteger(times) && times >= 1 && times <= 12)) fail(si, `${name} takes a whole number of times from 1 to 12`);
        const each = K.hold && o.for ? o.for : K.each, pulse = K.hold && o.for ? Math.max(0.3, o.for - 0.2) : K.pulse, count = K.hold ? 1 : times ?? K.n;
        const len = 0.1 + count * each + (K.hold ? 0 : 0.15), pitch = (av?.size ?? 1) * (av?.k ?? 1) * (o.pitch ?? 1);
        a.acts.push({ t0: t, t1: t + len, type: name, cry: { each, pulse, count, lead: 0.1 } });
        for (let k = 0; k < count; k++) sfx.push({ t: t + 0.1 + k * each, type: 'cry', name, pitch, len: pulse });
        cries.push([t + 0.1, t + 0.1 + (count - 1) * each + pulse]);
        dur = Math.max(dur, len);
      } else if (type === 'eat' || type === 'drink') {
        // İçmek (drink): hayvan adı verilen (ya da en yakın) kaba yürür, başını indirir, diliyle içer, başını kaldırıp dudaklarını yalar.
        // İki ayaklı elindeki bardaktan yudumlar. Yemek (eat) ile aynı düzenek: `eat` kap ve bardakla eskisi gibi çalışır, doğru sözcük `drink`tir.
        const dk = type === 'drink' ? (() => {
          const want = typeof arg === 'string' ? arg : arg?.prop ?? null, quad = QUAD_KINDS.includes(a.spec.kind), holding = a.holds.at(-1)?.[1] ?? null;
          if (want != null && !['bowl', 'cup'].includes(A[want].spec.kind)) fail(si, `${n} cannot drink from "${want}" (a ${A[want].spec.kind}): drink takes a bowl on the ground or a held cup`);
          if (quad) {
            if (holding) fail(si, `${n} carries "${holding}"; put it down before drinking: ["put", "${holding}"]`);
            const bowl = want ?? names.filter((m) => A[m].spec.kind === 'bowl' && lies(m)).sort((p, q) => near(a, p) - near(a, q))[0];
            if (!bowl) { const zs = worldShore(spec.set)?.(a.pos[0], a.pos[1]); if (zs != null) { const at = [a.pos[0], zs - 0.42] /* ön ayaklar sığ suya girer: gövde alçalır, ağız suya yetişir */, ta = walkUp(at, t, 0.3); return { lake: at, t: ta > t ? ta + 0.3 : t }; } } /* göl setinde kap yoksa hayvan su çizgisine yürür, ön ayakları kıyıda içer */
            if (!bowl) fail(si, `${n} has nothing to drink from: add a bowl to the cast, e.g. "water": { "kind": "bowl", "fill": "water", "at": [1, 0.5] }`);
            if (A[bowl].spec.kind !== 'bowl' || !lies(bowl)) fail(si, `${n} drinks from a bowl that stands on the ground; "${bowl}" is ${A[bowl].spec.kind === 'bowl' ? 'held by somebody' : `a ${A[bowl].spec.kind}`}`);
            const ta = walkUp(A[bowl].pos, t); return { bowl, t: ta > t ? ta + 0.25 : t }; // varınca durur, sonra eğilir: yürüyüşün son adımı sokulma adımına karışmaz
          }
          if (!holding || A[holding].spec.kind !== 'cup') fail(si, `${n} must hold a cup to drink: ["pick", "${want ?? names.find((m) => A[m].spec.kind === 'cup') ?? 'cup'}"] in a step before${holding ? ` (now holds "${holding}")` : ''}`);
          if (want != null && want !== holding) fail(si, `${n} holds "${holding}", not "${want}"`);
          return { cup: holding, t };
        })() : null, tStep = t;
        // Kemiği yatarak kemirecek gerçekçi köpek uzaktaysa önce gerçekten yürür: uzun sokulma adımında (ve dönüşünde) basan pati kayıyordu.
        const far = !dk && QUAD_KINDS.includes(a.spec.kind) && a.spec.style === 'real' && !a.holds.at(-1)?.[1] && ((typeof arg === 'object' && arg?.for) || DUR.eat) >= 4.2 ? names.filter((m) => FOOD_KINDS.includes(A[m].spec.kind) && lies(m) && near(a, m) < a.shape.nose + 1.2).sort((p, q) => near(a, p) - near(a, q))[0] : null, tFar = far && A[far].spec.kind === 'bone' ? walkUp(A[far].pos, t, 0.45) : t; /* yarım metreden uzunu sokulma adımı değil yürüyüştür */
        { const t = dk?.t ?? (tFar > tStep ? tFar + 0.5 : tStep); // içmeye (ya da uzaktaki kemiğe) yürüyen, varınca başlar
        const o = typeof arg === 'object' && arg ? arg : {}, len = o.for ?? DUR[type], held = a.holds.at(-1)?.[1] ?? null;
        const S = a.spec, person = S.kind === 'person', S0 = dk?.bowl ? dk.bowl : !held && QUAD_KINDS.includes(S.kind) ? names.filter((m) => FOOD_KINDS.includes(A[m].spec.kind) && lies(m) && near(a, m) < a.shape.nose + 1.2).sort((p, q) => near(a, p) - near(a, q))[0] : null, food = held ?? S0 ?? null; // dört ayaklı, önündeki yiyeceği yerden yer
        if (o.finish && !food) fail(si, `${n} holds nothing to finish; drop "finish" or add a hold first${a.shape ? ' (an animal also eats food that lies within reach)' : ''}`);
        const sips = !person && !a.shape && CHARACTER_KINDS.includes(S.kind ?? 'robot') && !QUAD_KINDS.includes(S.kind) && !!held && A[held].spec.kind === 'cup' /* çizgi iki ayaklı da bardağı ağzına götürür: kaldırır, yudumlar, indirir */, cyc = (person || sips) && held ? Math.max(1, Math.round((len - 0.25) / 1.35)) : 0, drink = !!food && A[food].spec.kind === 'cup', E = { t0: t, t1: t + len, type: 'eat', arg: { held: !!held, ...(cyc && { cycles: cyc, drink, ...(dk && A[food].spec.hot && { hot: true }) }) } }; E.what = food; if (dk) E.drink = true; if (!food && !dk?.lake) E.miss = names.filter((m) => FOOD_KINDS.includes(A[m].spec.kind) && lies(m)).sort((p, q) => near(a, p) - near(a, q))[0] ?? null; a.acts.push(E); // insan: her turda kaldırır, ısırır ya da yudumlar, indirir
        if (S0) { const fs = A[S0].spec.scale ?? 1, [r, h] = FOOD_LIE[A[S0].spec.kind]; Object.assign(E, { at: [...A[S0].pos], food: S0, r: r * fs * (dk?.bowl ? 0.2 : 1) /* içen ağız kabın kenarında değil suyun üstünde durur */, y: h * fs, tc: t + Math.min(Math.max(0.55 + 0.6 * Math.max(0, near(a, S0) - a.shape.nose - 0.35) + 0.5 * Math.max(0, a.shape.nose * 0.96 - near(a, S0)) /* yiyeceğe fazla yakın duran geri adım atar: o da süre alır */, mouthTurn(a, A[S0].pos, t) - 0.05), Math.max(0.55, Math.min(len * 0.45, len - 1.85)) /* sokulma ve geri çekilme yemeye en az bir saniye bırakır (bkz. eatBack) */), arg: { held: false, lick: !!dk || (A[S0].spec.kind === 'bowl' && ['water', 'milk'].includes(A[S0].spec.fill)), ...(dk && { lap: true }) } }); if (a.faces.at(-1)?.open && a.faces.at(-1).t > t - 0.5) a.faces.pop(); a.faces.push({ t, ...faceEvent(E.at), body: 1 }); looks.push({ who: n, t, step: si, to: E.at }); if (A[S0].spec.kind === 'bone' && S.style === 'real' && len - (E.tc - t) >= 3.35 + clamp((E.tc - t) * 0.92, 0.8, 1.5) /* yatış 0,95 + en az 1,2 sn kemirme + kalkış + geri çekilme */) { E.tw = E.tc; E.tb = clamp((E.tc - t) * 0.92, 0.8, 1.5) /* geri çekilme, yaklaşma kadar sürer: aynı yol daha kısa sürede gidilince patiler kayıyordu */; E.tc += 0.95; } mouthBy(a, E.tw ?? E.tc); /* gerçekçi köpek kemiği yatarak kemirir: önce yanına gelir (tw), sonra yatar (tc'de ağzı kemiktedir), sonda önce kalkar sonra geri çekilir */ }
        if (!S0 && dk?.lake) { Object.assign(E, { at: dk.lake, r: 0.02, y: -0.05 /* su, hayvanın bastığı kıyıdan biraz aşağıdadır */, tc: t + Math.min(Math.max(0.6 + 2.2 * a.shape.nose, mouthTurn(a, dk.lake, t)), len * 0.45), arg: { held: false, lick: true, lap: true } }); if (a.faces.at(-1)?.open && a.faces.at(-1).t > t - 0.5) a.faces.pop(); a.faces.push({ t, ...faceEvent(E.at), body: 1 }); looks.push({ who: n, t, step: si, to: E.at }); mouthBy(a, E.tc); } // gölden içmek: yiyecek yok, ağız su çizgisinin hemen ötesine iner
        const t0 = S0 || dk?.lake ? E.tc - 0.02 : t + 0.35; let bites = 0;
        if (cyc) { const each = len / cyc; for (let k = 0; k < cyc; k++) for (let q = 0; q < (drink ? 1 : 4); q++) if (q / CHEW < each * 0.55) sfx.push({ t: t + (k + BITE_AT) * each + q / CHEW, type: 'munch', ...(drink && { gain: 0.3 }) }); }
        else for (let k = 0; t0 + k / CHEW < t + len - 0.3; k++) { sfx.push({ t: t0 + k / CHEW, type: 'munch', ...(dk && { gain: 0.3 }) }); bites++; }
        // Isırıklar: her çiğneme sesinde (insanda her turun tepesinde) biraz eksilir (finish: tamamı; yoksa üçte biri kadar, yerdekinin yarısından çoğu). Zamanın kapalı fonksiyonu.
        if (food && FOOD_KINDS.includes(A[food].spec.kind) && !(E.tw && !o.finish) /* kemirilen kemik eksilmez: patinin altında olduğu gibi durur */) { const from = A[food].eaten, to = o.finish ? 1 : Math.min(0.84, from + (dk?.bowl ? Math.min(0.4, 0.07 * len) /* içilen kabın suyu azar azar iner */ : held ? 0.34 : 0.6)); if (A[food].spec.kind === 'bowl' && E.tc != null) (A[food].laps ??= []).push([E.tc, t + len - (dk ? 0.75 : 0.3)]); /* her dil darbesi kabın yüzeyinde halka açar (bkz. propPose: p.lap) */ A[food].bites.push(cyc ? { t0: t + (BITE_AT * len) / cyc, n: cyc, each: len / cyc, from, to } : { t0, n: Math.max(1, bites), each: 1 / CHEW, from, to }); A[food].eaten = to; }
        if (o.finish && !dk /* içilen bardak boşalır, elde kalır */ && (held || A[food].spec.kind !== 'bowl')) { A[food].vis.push([t + len - 0.2, 0]); if (held) a.holds.push([t + len - 0.2, null]); sfx.push({ t: t + len - 0.2, type: 'pop' }); }
        dur = Math.max(dur, t - tStep + len); }
      }
      else {
        const len = (typeof arg === 'object' && arg?.for) || (type === 'hug' || type === 'sleep' ? Math.max(DUR[type], step.for ?? 0) : (type === 'hop' || type === 'jump') && isBeast(a.spec) ? BEAST_LEAP[type] : DUR[type]) || 1; // sarılma ve uyku adım boyunca sürer
        if (type === 'point' && arg != null) { a.faces.push({ t, ...faceEvent(arg) }); looks.push({ who: n, t, step: si, to: lookTarget(arg) }); }
        if (type === 'hug') { for (const [k, o] of [[n, arg], [arg, n]]) A[k].faces.push({ t, ...faceEvent(o), ...(A[k].spec.kind === 'person' && { body: 1 }) }); looks.push({ who: n, t, step: si, to: arg }, { who: arg, t, step: si, to: n }); A[arg].acts.push({ t0: t, t1: t + len, type: 'hug', with: n }); sfx.push({ t: t + 0.3, type: 'sparkle' }); }
        let arg2 = arg;
        if (type === 'fall' && arg !== 'left' && arg !== 'right' && arg !== 'back') { // boş tarafa devrilir: en yakın oyuncunun tersine
          const near = names.filter((m) => m !== n && !A[m].isProp && A[m].pos).sort((p, q) => Math.abs(A[p].pos[0] - a.pos[0]) - Math.abs(A[q].pos[0] - a.pos[0]))[0];
          const gap = (dir) => Math.min(9, ...names.filter((m) => m !== n && !A[m].isProp && A[m].pos && (A[m].pos[0] - a.pos[0]) * dir > 0).map((m) => Math.abs(A[m].pos[0] - a.pos[0])));
          arg2 = Math.max(gap(1), gap(-1)) < 2.6 ? 'back' : gap(-1) >= gap(1) ? 'left' : 'right'; void near;
        }
        // Oturan dört ayaklı sıçramadan, dönmeden, gerinmeden önce ayağa kalkar: bu eylemler bacakların işidir (oturuşu bozmadan zıplayan köpek havada da oturuyordu).
        const tSit = t, up = QUAD_KINDS.includes(a.spec.kind) && ON_FEET.has(type) && sits(a) ? clamp(step.for == null ? SIT.other.stand : step.for - len, 0.3, SIT.other.stand) /* süresi yazılmış adımda kalkışın sonu sıçramanın çöküşüne karışır, eylem sonraki adıma taşmaz */ : 0; if (up) a.sits.push([t, 0, null]);
        const len0 = len, lag = Math.min(echo(n, 'acts', type, tSit), 0.14 * len0);
        { const t = tSit + up + lag, len = len0 - lag /* bitişi aynı kalır: adımın süresi değişmez */;
        a.acts.push({ t0: t, t1: t + len, base: tSit, type, arg: arg2, ...(type === 'fall' && arg2 !== arg && { auto: true }) });
        if (type === 'jump') sfx.push({ t: t + len * 0.2, type: 'boing' }, { t: t + len * 0.84, type: 'thud' });
        if (type === 'hop') sfx.push({ t: t + (isBeast(a.spec) ? BEAST_LEAP.load * len : 0.05), type: 'boing', hi: 1 });
        if (type === 'emote' || (type === 'surprise' && a.spec.kind !== 'person')) sfx.push({ t: t + 0.04, type: 'pop' });
        if (type === 'spin') sfx.push({ t, type: 'whoosh', len });
        if (type === 'dance' && (a.spec.kind === 'person' || isToon(a)) && !sits(a)) { const f = a.faces.at(-1); a.faces.push({ t: Math.max(t, f?.t ?? t), kind: 'angle', value: 0, body: 1 }); looks.push({ who: n, t, step: si, to: 'camera' }); /* konuşana bakış da bırakılır: yoksa gövdeyi yana çeker */ if (f && !f.open && !f.walk) a.faces.push({ ...f, t: Math.max(t + len, f.t) }); } // kameraya adımlayarak döner, bitince eski yönüne
        if (type === 'cheer') sfx.push({ t: t + 0.1, type: 'sparkle' });
        if (type === 'clap') for (let k = 0; k < 3; k++) sfx.push({ t: t + (len * (k + 0.5)) / 3, type: 'clap' }); // her temas anında
        if (type === 'fall') sfx.push({ t, type: 'whoosh', len: len * 0.16 }, { t: t + len * 0.17, type: 'thud' });
        if (type === 'facepalm') sfx.push({ t: t + len * 0.16, type: 'step' });
        if (type === 'sad') sfx.push({ t: t + 0.1, type: 'slide', len: Math.min(len, 1.1) });
        if (type === 'yawn') sfx.push({ t: t + len * 0.12, type: 'whoosh', len: len * 0.45 }); // nefes
        dur = Math.max(dur, up + lag + len); }
      }
      }
      // Peşinden gitme: liderin bu adımdaki her yürüyüşüne aynı sürede, yanında ya da arkasında eşlik eder. Hız süreden çıkar: köpek tırısa kalkar,
      // çocuk yarı koşar (bkz. stroll: quadGaitFor, CADENCE). Varış yeri ve yol, liderin gerçek yolu belli olunca planWalks içinde kesinleşir.
      if (a.follow) tails.push({ n, who: a.follow.who, go: () => { const F = a.follow, L = A[F.who];
        for (const lm of L.moves.filter((x) => x.step === si && !x.door && x.dist > 0.2)) {
          const up = sits(a) ? SIT[a.spec.kind === 'person' ? 'person' : 'other'].stand : 0, t0 = Math.max(lm.t0 + Math.min(0.22, (lm.t1 - lm.t0) * 0.12), a.moves.at(-1)?.t1 ?? 0); if (up) a.sits.push([t0, 0, null]); // lider bir an önce davranır
          const cross = (a.pos[0] - lm.from[0]) * Math.cos(lm.dir) - (a.pos[1] - lm.from[1]) * Math.sin(lm.dir), side = F.side ?? (Math.abs(cross) > 0.15 ? (cross > 0 ? 'left' : 'right') : Math.sin(lm.dir) <= 0 ? 'left' : 'right'); // yazılmadıysa bulunduğu yan; tam önünde ya da arkasındaysa kameraya yakın yan
          const gap = followGap(a, L, side, F.gap), slot = slotOf(lm.goal, lm.dir, side, gap), reach = Math.hypot(slot[0] - a.pos[0], slot[1] - a.pos[1]) / ((a.leg?.speed ?? WALK_SPEED) * 2.1) + 0.35; // uzakta başlayan önce yetişir: koşabildiği hızla gelir, liderden sonra varır (ışınlanmaz)
          const m = stroll({ to: slot, for: Math.max(0.4, lm.t1 - t0 - up + 0.1, a.leg?.quad ? 0 : reach), tail: true, then: lm.then }, false, t0 + up, up * 0.6);
          m.tail = { who: F.who, m: lm, side, gap, free: !F.side /* yanı yazar seçmedi: yol verirken değişebilir */ }; m.pal = F.who; dur = Math.max(dur, m.t1 - t);
          if (a.leg?.quad && side !== 'behind' && lm.then == null) Object.assign(m.end, { kind: 'angle', value: lm.dir, body: 1, open: false }), (m.tail.along = true); // yanında yürüyen hayvan gidiş yönüne bakarak durur: kameraya dönse sağrısı liderin bacaklarına girer
        } } });
    }
    for (const left = tails.splice(0); left.length;) { const i = left.findIndex((x) => !left.some((y) => y.n === x.who)); left.splice(Math.max(i, 0), 1)[0].go(); } // lider önce: zincirde (a → b → c) sıra bozulmaz
    if (step.for != null) dur = step.for;
    t += dur + (step.gap ?? 0);
  }
  for (const f of follows) if (!A[f.who].moves.length) early.push(`step ${f.si + 1}: ${f.n} follows ${f.who}, but ${f.who} never walks in this scene, so ${f.n} stays put. Give ${f.who} a walk, or remove the follow`);
  const end = t + (spec.tail ?? 1.2), duration = end - start;
  if (auto) planShots({ spec, A, names, shots, steps, talks, looks, sfx, end });
  if (!shots.length || shots[0].t > start + (spec.lead ?? 0.3) + 1e-6) shots.unshift({ t: start, spec: 'wide', via: null });
  shots[0].t = start;
  shots.forEach((s, i) => { s.t1 = shots[i + 1]?.t ?? end; });
  for (const s of shots) if ((typeof s.spec === 'string' ? s.spec.split(':')[0] : s.spec.type) === 'track') {
    const on = typeof s.spec === 'string' ? s.spec.split(':')[1]?.split(',') : s.spec.on && [].concat(s.spec.on);
    if (!(on ?? names).some((n) => A[n].moves.some((m) => m.t0 < s.t1 && m.t1 > s.t))) early.push(`step ${s.step + 1}: nobody ${on ? `of ${on.join(', ')} ` : ''}walks during this track shot, so the camera stands still; give them a "walk" in it, or use "full"`);
  }
  for (const s of subtitles) { const cut = shots.find((q) => q.t > s.end && q.t < s.t1); if (cut) s.t1 = cut.t; } // biten repliğin altyazısı sonraki çekime taşmaz
  steps.forEach((s, i) => { s.t1 = steps[i + 1]?.t ?? end; });
  const seen = planReactions(A, names, talks, end); // yanındakine olan bitene kendiliğinden tepki
  if (spec.gaze !== false) { planGaze(A, names, talks, looks, steps, seen); planEnds(A, names, talks); }
  // Sarılma adımın sonuna kadar sürer; ayrılma, ikisi de boşsa sonraki adımın ilk 0,6 saniyesinde olur.
  for (const n of names) for (const x of A[n].acts) if (x.type === 'hug' && x.arg && !x.with) {
    const o = x.arg, free = Math.min(end, ...[n, o].flatMap((k) => [...A[k].moves.map((m) => m.t0 - 0.35), ...A[k].acts.filter((y) => y.t0 > x.t0 + 0.05).map((y) => y.t0), ...A[k].sits.map(([s]) => s), ...A[k].vis.map(([s]) => s), ...A[k].attach.map((e) => e.t)].filter((s) => s > x.t0 + 0.05))), to = Math.min(x.t1 + 0.6, free);
    const y = A[o].acts.find((v) => v.type === 'hug' && v.with === n && Math.abs(v.t0 - x.t0) < 1e-6); if (to > x.t1) { if (y) y.t1 = to; x.t1 = to; }
  }
  // Adımı kendisinden kısa olan bütün gövde eylemi (1,5 sn'lik adımda 2,2 sn'lik gerinme) sıradaki eylem başlarken biter: yarıda kesilince havadaki arka pati bir karede yerine dönüyordu. En çok yarıya sıkışır.
  for (const n of names) if (isBeast(A[n].spec)) for (const x of A[n].acts) if (ON_FEET.has(x.type)) { const next = Math.min(...A[n].acts.filter((y) => y.t0 > x.t0 + 0.05).map((y) => y.t0), ...A[n].moves.filter((m) => m.t0 > x.t0 + 0.05).map((m) => m.t0)); if (next < x.t1) x.t1 = Math.max(next, x.t0 + (x.t1 - x.t0) / 2); }
  // İnsan, kendi sıradaki işine kadar uyur (stand: uyanıp kalkar).
  for (const n of names) if (A[n].spec.kind === 'person') for (const x of A[n].acts) if (x.type === 'sleep') {
    const a = A[n], up = a.sits.find(([s, v]) => !v && s >= x.t1 - 0.05)?.[0], next = Math.min(end, up != null ? up + 1.3 : Infinity, ...[...a.moves.map((m) => m.t0), ...a.acts.filter((y) => y !== x).map((y) => y.t0), ...a.sits.filter(([, v]) => v).map(([s]) => s), ...a.holds.map(([s]) => s), ...talks.filter((q) => (q.who ?? q.n) === n).map((q) => q.t0 ?? q.t), ...a.vis.map(([s]) => s)].filter((s) => s > x.t0 + 0.3));
    if (next > x.t1) x.t1 = next;
  }
  // Ruh halinin değişebileceği anlar: geçiş yumuşatması bunlara bakar (kareler arasında durum tutulmaz).
  for (const n of names) {
    const a = A[n], ts = a.moods.map(([mt]) => mt);
    for (const x of a.acts) { if (x.type === 'fall') ts.push(x.t0, x.t0 + (x.t1 - x.t0) * 0.3, x.t0 + (x.t1 - x.t0) * 0.8, x.t1); else if (ACT_MOOD[x.type]) ts.push(x.t0, x.t1); }
    a.cuts = [...new Set(ts)].sort((p, q) => p - q);
  }
  planActing(A, names, talks, start, end);
  const C = { actors: A, names, shots, titles, subtitles, sfx, marks, steps, shakes, narration, cards, cries, talks, start, end, duration, doorsEst: openable, doors: openable, doorInit, doorMoves, doorRefs, early: early.map((w) => `Screenplay${spec.sceneLabel ?? ''}, ${w}`), warnings: [], label: spec.sceneLabel ?? '' };
  C.obstacles = (typeof spec.set === 'object' && Array.isArray(spec.set?.props) ? spec.set.props : []).filter((p) => SET_PROP_GIRTH[p.type] && Array.isArray(p.at)).map((p) => ({ x: p.at[0], z: p.at[1], r: SET_PROP_GIRTH[p.type] * (p.scale ?? 1), name: `the ${p.type}` }));
  C.frameAspect = spec.aspect ?? 16 / 9; C.shots0 = [...shots]; // kurulum çekim listesini değiştirebilir (recut); yer planı hep yazılmış olana bakar
  planStage(C);
  return C; // adım sesleri: planWalks → stepSounds
}

const HAND_GLIDE = 0.24; // insanın aldığı, koyduğu ve verdiği eşya elle yeri arasındaki payı bu sürede kapatır: 0,1 saniyede elin yetişemediği birkaç santim tek karede sıçrama olarak görünüyordu
const CAMERAS = ['auto', 'manual'], CLOSER = 0.78; // CLOSER: motorun seçtiği ikili ve boy çekiminin yakınlaşması
/** Çekimleri kim seçer: "auto" (motor) ya da "manual" (yazar). Yazılmadıysa: senaryoda tek bir çekim bile varsa yazar, yoksa motor. Saf. */
function cameraOf(spec) {
  if (spec.camera != null && !CAMERAS.includes(spec.camera)) throw new Error(`Screenplay${spec.sceneLabel ?? ''}: unknown camera "${typeof spec.camera === 'string' ? spec.camera : JSON.stringify(spec.camera)}" (known: ${CAMERAS.join(', ')})`);
  return spec.camera ?? ((spec.scenes ?? [spec]).some((sc) => Array.isArray(sc?.script) && sc.script.some((st) => st?.shot)) ? 'manual' : 'auto');
}
/**
 * Motorun seçtiği çekimler: adımlar vuruşlara çevrilir (kim ne yapıyor, kiminle, ne kadar sürüyor), planı direct.js çıkarır. Yazılmış çekimler yerinde kalır.
 * shots ve steps yerinde değiştirilir.
 */
function planShots({ spec, A, names, shots, steps, talks, looks, sfx, end }) {
  const folkAt = (t, t1) => names.filter((n) => !A[n].isProp && (visibleAt(A[n], t + 0.02) || A[n].vis.some(([s, v]) => v && s > t && s < t1 - 0.1))), at = (n, t) => { const p = locate(A[n], t); return [p.x, p.z]; };
  const gap = (a, b, t) => { const p = at(a, t), q = at(b, t); return Math.hypot(p[0] - q[0], p[1] - q[1]); }, tall = (n) => { const a = A[n]; return a.spec.kind === 'person' ? (a.seatDims ??= personSeat(a.spec)).H : a.shape ? a.shape.nose * 1.4 : 1.9 * (a.spec.scale ?? 1); };
  const low = (a, t) => { let v = 0; for (const [s, k] of a.sits) if (s <= t + 0.05) v = k; return v || asleepAt(a, t + 0.05) ? 1 : 0; }, upright = (n) => !A[n].shape && !['model', 'cutout', 'blob'].includes(A[n].spec.kind);
  const over = (a, b, t) => { const d = gap(a, b, t), k = tall(a) / tall(b); return upright(a) && upright(b) && low(A[a], t) === low(A[b], t) && d > 0.95 && d < 4.5 && k > 0.7 && k < 1.45; }; // omuz üstü ancak boyları yakın, ayakta (ya da birlikte oturan) iki kişide okunur
  talks.sort((x, y) => x.t0 - y.t0); let turn = 0, said = null;
  const beats = spec.script.map((step, i) => {
    const t = steps[i].t, t1 = steps[i + 1]?.t ?? end, folk = folkAt(t, t1), acts = [], own = names.flatMap((n) => A[n].moves.filter((m) => m.step === i && m.door == null && !m.auto && m.pal == null || m.step === i && m.tail).map((m) => ({ n, m }))), far = own.find(({ m }) => m.t1 - m.t0 >= 1.7 && m.dist >= 2.2);
    if (step.title || step.card != null) said = null;
    for (const n of names) if (!A[n].isProp && step[n] != null) {
      const list = actionsOf(step[n], () => {}).map((v) => (Array.isArray(v) ? v : [v])), mood = list.find(([a]) => a === 'mood'), act = list.find(([a]) => !INSTANT.has(a)) ?? list.find(([a]) => a === 'show') ?? (mood && t1 - t > 0.4 ? mood : null); if (!act) continue;
      const [name, arg] = act, L = SAYS.has(name) ? talks.find((q) => q.who === n && q.step === i) : null, x = { who: n, name, quad: !!A[n].shape && !isBeast(A[n].spec), ...(name === 'mood' && { small: true }) };
      if (L) {
        if (said == null || L.t0 - said > 2.5) turn = 0; else if (!acts.some((y) => y.line)) turn++; said = L.t1;
        x.line = true; x.to = pickAddressee(talks, talks.indexOf(L), A); x.turn = turn; x.warm = !!mood || /[!…]|\.\.\./.test(typeof arg === 'string' ? arg : arg.text); x.over = typeof x.to === 'string' && !!A[x.to] && over(x.to, n, t);
      } else for (const m of [typeof arg === 'string' ? arg : null, arg?.who, arg?.to, arg?.from, arg?.prop && name === 'take' ? names.find((q) => A[q].holds.some(([s, p], k, H) => p === arg.prop && s < t && !(H[k + 1]?.[0] < t))) : null]) if (typeof m === 'string' && A[m] && !A[m].isProp && m !== n) { x.to ??= m; x.far = gap(n, m, t) > 2.6; }
      const w = own.find((y) => y.n === n); if (w && !x.to) x.to = folk.filter((m) => m !== n).map((m) => [m, Math.hypot(at(m, t1)[0] - w.m.goal[0], at(m, t1)[1] - w.m.goal[1])]).sort((p, q) => p[1] - q[1]).find(([, d]) => d < 2)?.[0];
      acts.push(x);
    }
    for (const { n, m } of own) { let x = acts.find((y) => y.who === n && !y.line); if (!x) { if (!m.tail) continue; acts.push((x = { who: n, name: 'walk', small: true })); } if (far && (m === far.m || (Math.cos(m.dir - far.m.dir) > 0.7 && m.t1 - m.t0 > 1))) x.trip = far.n; }
    const rush = i > 0 && names.some((n) => A[n].moves.some((m) => m.t0 < t - 0.05 && m.t1 > t + 0.15) || A[n].acts.some((x) => x.type !== 'sleep' && x.t0 < t - 0.05 && x.t1 > t + 0.25));
    return { t, t1, folk, acts, rush, title: !!step.title, card: step.card, narrate: step.narrate != null, via: !!step.via, forced: step.shot ? { ...(({ type, on }) => ({ type: type ?? 'full', on: [].concat(on) }))(parseShot(step.shot, folk)), spec: step.shot } : null };
  });
  // Yan yana duran iki ayaklıların grup çekimi geniş çekimle neredeyse aynı boydadır; gövdeler bütün kalacak kadar yaklaşılır ki kesme bir şey göstersin.
  const aspect = spec.aspect ?? 16 / 9, near = (s, t) => { if (aspect < 1.05 || (s.type !== 'two' && s.type !== 'full') || !s.on.every(upright)) return null; const X = s.on.map((n) => at(n, t)[0]); return (Math.max(...X) - Math.min(...X) + 1.6) / aspect < Math.max(...s.on.map(tall)) * 1.2 ? CLOSER : null; };
  const sizeOf = (s, t) => { const on = s.on.filter((n) => A[n]), H = Math.max(1, ...on.map(tall)); if (s.type === 'close') return H * 0.9; if (s.type === 'medium' || s.type === 'over') return H * 1.25; const X = on.map((n) => at(n, t)[0]), S = SHOTS[s.type] ?? SHOTS.full; return Math.max(H * (S.fill ?? 1.7), (Math.max(...X) - Math.min(...X) + 2 * S.pad * Math.min(1, aspect)) / aspect) * (near(s, t) ?? 1); };
  const plan = directShots(beats, { end, last: spec.last !== false, sizeOf });
  shots.length = 0;
  for (const { i, type, on, spec: written } of plan) {
    const all = type === 'wide', zoom = near({ type, on }, steps[i].t), cut = written ?? (all ? 'wide' : zoom ? { type, on, zoom } : `${type}:${on.join(',')}`), via = spec.script[i].via ?? null;
    shots.push({ t: steps[i].t, spec: cut, via: shots.length || via !== 'whip' ? via : null, step: i, ...(!written && { auto: true }) }); steps[i].shot = written ? (typeof cut === 'string' ? cut : cut.type ?? 'full') : all ? 'wide' : `${type}:${on.join(',')}`;
    if (!written && via === 'whip' && shots.length > 1) sfx.push({ t: Math.max(0, steps[i].t - WHIP / 2), type: 'whoosh', len: WHIP });
  }
}

/** Hedefi söylenmemiş yürüyüşlerin sonu: oyuncu birazdan (5 sn içinde) konuşacağı ya da dinleyeceği kişiye dönük durur; konuşma bitince kameraya döner. */
function planEnds(A, names, talks) {
  for (const n of names) {
    const a = A[n];
    a.moves.forEach((m, i) => {
      if (!m.end?.open || a.isProp) return;
      const k = a.faces.indexOf(m.end), nextMove = a.moves[i + 1]?.t0 ?? Infinity, L = talks.find((x) => x.t0 >= m.t1 - 0.3 && x.t0 < nextMove && x.t0 - m.t1 < GAZE.link);
      if (!L) return;
      const who = L.who === n ? L.addressee : L.who;
      if (typeof who !== 'string' || who === 'camera' || !A[who] || who === n || (a.faces[k + 1]?.t ?? Infinity) < L.t0) return;
      Object.assign(m.end, { kind: 'actor', value: who, body: 0.85 });
      let last = L.t1; // aynı kişiyle süren konuşmanın sonu
      for (const x of talks) if (x.t0 > L.t0 && x.t0 - last < GAZE.bridge && (x.who === n || x.who === who)) last = x.t1;
      if ((a.faces[k + 1]?.t ?? Infinity) > last + GAZE.hold) a.faces.splice(k + 1, 0, { t: last + GAZE.hold, kind: 'angle', value: 0, body: 1 });
    });
  }
}

/** Bir oyuncunun ya da eşyanın t anındaki yeri; elde taşınıyorsa ya da görünmüyorsa null (yolun üstünde değildir). */
function standsAt(C, n, t) {
  const a = C.actors[n];
  if (!visibleAt(a, t)) return null;
  let e = null; for (const x of a.attach) if (t >= x.t) e = x;
  if (e?.to) return null;
  if (e && !a.moves.some((m) => m.t0 >= e.t && m.t0 <= t)) return { x: e.at[0], z: e.at[1] };
  return locate(a, t);
}
/**
 * Yolları, devrilmeleri ve oturakları birlikte çıkarır. Oturağın yeri yolun sonundan, yol da oturağın çevresinden dolaşmaktan çıkar: ikisi
 * oturana kadar (en çok dört kez) yinelenir. Oturak sahne boyunca durduğu için sahnenin her yürüyüşüne, oturacak kişininkine de engeldir.
 */
function planStage(C, opts = {}) {
  for (const n of C.names) { const a = C.actors[n]; if (a.start0) { a.start = a.start0; a.start0 = null; } for (const m of a.moves) m.aside = null; } // önceki planın yana açtığı yerler silinir
  stageOnce(C, opts);
  if (planSpread(C, opts)) stageOnce(C, opts);
}
function stageOnce(C, opts) {
  C.turnSides = null; C.statics = bindSeats(C, opts.seats, opts.obstacles ?? []); bindDoors(C, opts.doors); opts = { ...opts, obstacles: C.statics }; C.seats = []; planWalks(C, opts); planFalls(C); planSeats(C);
  for (let k = 0, seen = ''; k < 4 && C.seats.length; k++) {
    const now = C.seats.map((s) => [s.x, s.z, s.yaw].map((v) => v.toFixed(3))).join();
    if (now === seen) break;
    seen = now; planWalks(C, opts); planFalls(C); planSeats(C);
  }
  for (let k = 0; k < 2 && planOpen(C); k++) { planWalks(C, opts); planFalls(C); planSeats(C); } // açılan gövde sonraki yürüyüşün ilk yönünü değiştirir
  C.turnSides = null; // plan sırasında yarım yollarla bulunan taraflar atılır
}
/** Oyuncunun t anındaki görünen parçaları: baş ve gövde, dünyadaki yeri ve yarı eniyle [{ x, z, r, y0, y1, head? }]. H: boylar, heads: başın yarı eni (insanda portreden). */
function figureAt(C, n, t, H) {
  const a = C.actors[n], h = H[n], g = groundAt(C, a.start[0], a.start[1]);
  if (a.shape && a.shape.nose) { const B = bodyCircles(C, n, t); return B.length ? B.map((c, i) => (i === 1 ? { x: c.x, z: c.z, r: c.r, y0: g + Math.max(0, h - 2.1 * c.r), y1: g + h, head: true } : i === 0 ? null : { x: c.x, z: c.z, r: c.r * 0.9, y0: g + h * 0.12, y1: g + Math.min(h * 0.8, h * 0.25 + 2 * c.r) })).filter(Boolean) : []; }
  const q = spot(C, n, t), y = groundAt(C, q.x, q.z), top = y + h - (q.low ?? 0), man = a.spec.kind === 'person', hh = man ? h * 0.145 : Math.min(h * 0.55, 1.9 * toonHead(a)), hr = man ? h * 0.074 : toonHead(a) * 0.95;
  return [{ x: q.x, z: q.z, r: hr, y0: top - hh, y1: top, head: true }, { x: q.x, z: q.z, r: h * (man ? 0.115 : 0.19), y0: y + (q.low ? 0 : h * (man ? 0.42 : 0.18)), y1: top - hh }, ...(q.low || !man ? [] : [{ x: q.x, z: q.z, r: h * 0.075, y0: y, y1: y + h * 0.42 }])];
}
/** Kurulmuş kameradan (matrisi güncel) figürlerin örtülme zararı: wanted'dakilerin crowdCost'u. figs: [[ad, parçalar]]. Döner: { sum, worst, by: { ad: zarar } }. */
function pressOf(cam, figs, wanted, aspect) {
  cam.getWorldDirection(_d);
  const F = figs.map(([n, P]) => { const rects = []; for (const p of P) { const q = plate(cam, p.x, p.z, p.r, p.y0, p.y1, aspect); if (q) rects.push(Object.assign(q, { head: !!p.head })); } return { n, far: 0, rects }; }), R = crowdCover(F), out = { sum: 0, worst: 0, by: {}, cover: Object.fromEntries(F.map((f, i) => [f.n, R[i]])) };
  F.forEach((f, i) => { if (!f.rects.length) return; const v = crowdCost(R[i]) * (wanted.includes(f.n) ? 1 : 0.5) /* kadraja alınmamış ama görünen kişi de üst üste binmesin */; out.by[f.n] = v; out.sum += v; out.worst = Math.max(out.worst, v); });
  return out;
}
const pressed = (p, n) => p.sum / Math.max(1, n) * 0.5 + p.worst * 0.5; // kalabalıkta tek kişinin görünmemesi de ağır basar
const CROWD = 0.16; // kameranın yer aradığı kalabalık zararı (pressed): bir kişinin yüzünün üçte biri örtülüyken iki kişilik çekimde buna ulaşır
const LOOSE = new Set([...SOLO, 'spin', 'dance', 'point', 'fall', 'throw']); // ayakta, yerini başka bir şeye göre seçmeden yapılanlar
const ASIDE = 0.24; // yazılan yerden en çok bu kadar (kendi boyunun oranı) açılınır: yetişkinde yarım birim, çocukta ve çizgi karakterde daha az
/** Oyuncunun kurulumdan önce bilinen boyu (birim). */
const roughHeight = (a) => { if (a.spec.kind === 'person') return (a.seatDims ??= personSeat(a.spec)).H; if (a.shape) return a.shape.bodyR * 2.1 + a.shape.headR * 1.7; return 1.9 * (a.spec.scale ?? 1); };
/**
 * Kalabalıkta yana açılma. Bir grup çekiminde biri ötekinin arkasında kalıyorsa ve kamera az dönerek (±22°) herkesi göremiyorsa, yeri bir işe bağlı olmayan (ayakta duran; oturmayan,
 * birine ya da bir eşyaya dokunmayan, peşinden gidilmeyen) oyuncular duruşlarını yazılan yerin yanına kaydırır: sette figüranın bir adım açılması gibi. Pay kendi boyunun ASIDE
 * kadarıdır; engele, suya, başkasının yanına girilmez ve kazanç belirgin değilse yazılan yer kalır. Duruş, bir yürüyüşün sonundan sonrakine kadar aynıdır: sahne içinde fazladan hareket olmaz.
 * Döner: bir yer değişti mi. Yalnız senaryoya ve mekânın planına bağlıdır (önceki kurulumda ölçülen boylar kullanılmaz).
 */
function planSpread(C, { obstacles = [], wet = null } = {}) {
  const crew = C.names.filter((n) => !C.actors[n].isProp && !['cutout', 'model'].includes(C.actors[n].spec.kind) && !C.actors[n].spec.actor); if (crew.length < 2 || !C.shots0?.length) return false;
  const H = Object.fromEntries(C.names.map((n) => [n, C.actors[n].isProp ? 0.6 * (C.actors[n].spec.scale ?? 1) : roughHeight(C.actors[n])])), aspect = C.frameAspect ?? 16 / 9, radii = Object.fromEntries(C.names.map((n) => [n, Math.max(0.2, girth(C.actors[n]))]));
  const D = Object.assign(Object.create(C), { radii, portraits: null, snouts: null, faceAt: null, box: null, ground: null, heights: null, turnSides: null, keep: null, restAt: null });
  // Duruşlar: sahnenin başı ve her yürüyüşün sonu, sonraki yürüyüşe kadar.
  const held = (n, t0, t1) => { const a = C.actors[n]; return a.sits.some(([s]) => s < t1) || a.naps?.length || a.acts.some((x) => x.t0 < t1 && x.t1 > t0 && !LOOSE.has(x.type)) || a.acts.some((x) => x.type === 'eat' && x.at && x.t0 < t1 && x.t1 > t0) || C.names.some((b) => b !== n && C.actors[b].acts.some((x) => x.t0 < t1 + 0.5 && x.t1 > t0 && x.type !== 'throw' && x.type !== 'point' && [x.with, x.to, x.from, x.arg, x.mate].includes(n))); };
  const stands = []; for (const n of crew) { const a = C.actors[n]; for (let i = -1; i < a.moves.length; i++) { const m = a.moves[i] ?? null, next = a.moves[i + 1]; if (next?.door != null && !m) continue; const t0 = m ? m.t0 : C.start, t1 = next?.t0 ?? C.end; if (m && (m.tail || m.pal || m.auto || m.door != null || m.backs || C.names.some((b) => C.actors[b].moves.some((x) => x.tail?.m === m)) /* peşinden gidilen: yeri öteki yürüyüşlerin de yeridir */) || typeof a.spec.at === 'string' || a.doorStart || held(n, m ? m.t1 : t0, t1) || next?.auto || next?.pal) continue; stands.push({ n, m, t0: m ? m.t1 : t0, t1, d: [0, 0] }); } }
  if (!stands.length) return false;
  const AZ = [0, 11, -11, 22, -22].map(deg), jobs = [];
  for (const s of C.shots0) {
    const S = parseShot(s.spec, C.names); if (S.frame !== 'all' && S.frame !== 'group') continue;
    const shot = shotOf(D, s), at = [];
    for (const u of [0.2, 0.55, 0.9]) { const t = lerp(s.t, s.t1, u); if (crew.some((n) => C.actors[n].moves.some((m) => m.t0 < t && m.t1 > t))) continue; /* yürüyen birinin geçişi için yer değiştirilmez */ const on = crew.filter((n) => visibleAt(C.actors[n], t)), want = on.filter((n) => shot.on.includes(n)); if (want.length && on.length > 1) at.push({ t, want, figs: on.map((n) => [n, figureAt(D, n, t, H)]), own: on.map((n) => stands.find((q) => q.n === n && t >= q.t0 - 0.02 && t <= q.t1 + 0.02) ?? null), cams: [] }); }
    if (at.length) jobs.push({ shot, at, az: shot.az != null ? [0] : AZ });
  }
  const camera = (J, q, i) => (q.cams[i] ??= (() => { const c = new THREE.PerspectiveCamera(50, aspect); aimShot(c, { ...J.shot, fix: J.az[i] ? { az: J.az[i] } : null }, D, H, q.t, aspect); c.updateMatrixWorld(); return c; })());
  const costOf = (J) => { let best = Infinity; for (let i = 0; i < J.az.length && best > 0.02; i++) { let v = Math.abs(J.az[i]) * 0.3; for (const q of J.at) { if (v >= best) break; const figs = q.figs.map(([n, P], k) => { const o = q.own[k]; return [n, o && (o.d[0] || o.d[1]) ? P.map((p) => ({ ...p, x: p.x + o.d[0], z: p.z + o.d[1] })) : P]; }); v += pressed(pressOf(camera(J, q, i), figs, q.want, aspect), q.want.length) / J.at.length; } best = Math.min(best, v); } return best; };
  for (const J of jobs) J.v = costOf(J);
  const bad = jobs.filter((J) => J.v > 0.3); if (!bad.length) return false;
  const walls = [...C.obstacles, ...(C.statics ?? obstacles), ...(C.seats ?? []).flatMap(seatCircles)], room = (q, d) => { // yeni yer boş mu: engelin, suyun ve yanındakinin dışında
    const a = C.actors[q.n], L = locate(a, q.t0 + 0.01), x = L.x + d[0], z = L.z + d[1], me = girth(a); if (wet?.(x, z)) return false;
    if (walls.some((o) => { const r = Math.hypot(o.x - x, o.z - z); return r < o.r + me * 0.8 && r < Math.hypot(o.x - L.x, o.z - L.z); })) return false;
    for (const b of C.names) { if (b === q.n || !girth(C.actors[b])) continue; for (const t of [q.t0 + 0.05, (q.t0 + q.t1) / 2, q.t1 - 0.05]) { const p = standsAt(C, b, t); if (!p) continue; const o = stands.find((v) => v.n === b && t >= v.t0 - 0.02 && t <= v.t1 + 0.02), px = p.x + (o?.d[0] ?? 0), pz = p.z + (o?.d[1] ?? 0), long = a.shape || C.actors[b].shape ? 1.5 : 1.05; if (Math.hypot(px - x, pz - z) < (me + girth(C.actors[b])) * long && Math.hypot(px - x, pz - z) < Math.hypot(px - L.x, pz - L.z) - 0.01) return false; } }
    return true;
  };
  let moved = false;
  for (let round = 0; round < 2; round++) for (const q of stands) {
    const mine = jobs.filter((J) => J.at.some((p) => p.own.includes(q))); if (!mine.some((J) => bad.includes(J) && J.v > 0.15)) continue;
    const tol = ASIDE * H[q.n], sum = (d) => { q.d = d; return mine.reduce((v, J) => v + costOf(J), 0) + 0.12 * Math.hypot(...d) / tol; }, was = q.d, v0 = sum(was); let best = v0, pick = was;
    for (const k of [0.5, 1]) for (let i = 0; i < 12; i++) { const g = (i / 12) * Math.PI * 2, d = [round2(Math.sin(g) * tol * k), round2(Math.cos(g) * tol * k)]; if (!room(q, d)) continue; const v = sum(d); if (v < best - 0.03) { best = v; pick = d; } }
    q.d = v0 - best > 0.12 ? pick : was; if (q.d !== was) { moved = true; for (const J of mine) J.v = costOf(J); }
  }
  for (const q of stands) if (q.d[0] || q.d[1]) { if (q.m) q.m.aside = q.d; else { const a = C.actors[q.n]; a.start0 = a.start; a.start = [round2(a.start[0] + q.d[0]), round2(a.start[1] + q.d[1])]; } }
  return moved;
}
const STAGED = new Set(['laugh', 'clap', 'think', 'shrug', 'cheer', 'facepalm', 'yawn', 'stretch', 'surprise', 'sad', 'shiver', 'eat']); // yüzle ve kolla seyirciye oynanan tepkiler (selam, baş sallama ve el sallama birine yapılır)
const OPEN = { back: 1.6, turned: 0.6, hold: 1.1, act: 0.7 }; // sırt sayılan açı, açılınca kameraya kalan açı (radyan: üç çeyrek), boş duruşun ve eylemin en az süresi (sn)
/**
 * Seyirciye açılma (sahne kuralı). Eşya alırken, koyarken, verirken ya da kapıyla uğraşırken motorun döndürdüğü oyuncu işi bitince oraya dönük kalır; masa
 * derindeyse yediği, içtiği, güldüğü hep sırtından görünürdü. Kimseyle konuşmuyorsa ve grup çekiminde kameraya arkası dönükse, geldiği yandan çekimin kamerasına üç
 * çeyrek açılır. Yazarın verdiği yöne (look, face, then, facing) dokunulmaz; tek kişilik çekimde kamera zaten yüzün önüne geçer. Kendiliğinden koyduğu eşya için yerine
 * yeniden döner. Olayları a.faces'e `stage` imiyle yazar; yinelenen çağrıda öncekiler silinir. Döner: yeni bir şey eklendi mi.
 */
function planOpen(C) {
  let changed = false;
  for (const n of C.names) {
    const a = C.actors[n]; if (a.isProp || a.spec.kind === 'cutout' || a.spec.aid === 'wheelchair') continue;
    const old = a.faces.filter((e) => e.stage), base = a.faces.filter((e) => !e.stage); a.faces.splice(0, a.faces.length, ...base); if (a.gaze0) a.gaze = a.gaze0; if (old.length) C.turnSides = null;
    const put = (e) => { const i = a.faces.findIndex((f) => f.t > e.t); a.faces.splice(i < 0 ? a.faces.length : i, 0, e); C.turnSides = null; }, made = [];
    for (const [i, e] of base.entries()) {
      if (!e.auto) continue;
      // Oyuncunun bu yönde serbest kaldığı aralık: sıradaki yön olayına, yürüyüşe, oturmaya ya da birine dokunan eyleme kadar.
      const end = Math.min(C.end, base[i + 1]?.t ?? Infinity, ...a.moves.filter((m) => m.t0 > e.t + 0.05).map((m) => m.t0 - (m.pre || TURN_LEAD)), ...a.sits.filter(([s, v]) => v && s > e.t).map(([s]) => s), ...a.acts.filter((x) => x.t0 > e.t + 0.05 && !SOLO.has(x.type) && !(x.type === 'put' && x.auto)).map((x) => x.t0));
      const work = a.acts.find((x) => !SOLO.has(x.type) && x.t0 > e.t - 0.1 && x.t0 < e.t + 0.1), from = !work ? e.t + 0.5 : work.tc != null ? lerp(work.tc, work.t1, 0.7) : work.t1, back = a.acts.filter((x) => x.type === 'put' && x.auto && x.t0 > e.t + 0.05 && x.t0 < end);
      let open = false;
      for (let t = from; t < end - 0.5; t += 0.1) {
        const p = back.find((x) => x.t0 > t - 0.1 && x.t0 - 0.15 <= t && !x.faced); // kendi koyduğu eşya: konacağı yere döner, sonra yeniden açılır
        if (p) { p.faced = true; if (open) { const f = { t: p.t0 - 0.15, ...faceEvent(p.at), stage: true }; put(f); made.push(f); open = false; } t = lerp(p.tc, p.t1, 0.7); continue; }
        const s = C.shots.findLast((q) => t >= q.t - 1e-6); if (!s) continue;
        const S = parseShot(s.spec, C.names); if (S.frame !== 'all' && S.frame !== 'group') { t = Math.max(t, s.t1 - 0.1); continue; }
        const g = (a.gaze ?? []).findLast((q) => q.t <= t + 0.05); if (g?.to != null) continue; // konuşuyor ya da dinliyor
        if (!visibleAt(a, t) || asleepAt(a, t) || a.sits.findLast(([q]) => q <= t)?.[1]) continue;
        const stop = Math.min(end, back.find((x) => x.t0 > t)?.t0 ?? Infinity, (a.gaze ?? []).find((q) => q.t > t + 0.05 && q.to != null)?.t ?? Infinity), act = a.acts.find((x) => SOLO.has(x.type) && x.t0 < t + 0.15 && Math.min(x.t1, stop) - t > OPEN.act && (e.auto !== 'door' || x.type === 'eat'));
        if (!act && (e.auto !== 'hands' || Math.min(stop, s.t1) - t < OPEN.hold)) continue;
        const L = locate(a, t), az = deg(S.az ?? 0), yaw = facing(C, a, n, L, t, null).yaw, off = wrap(yaw - az); if (Math.abs(off) < OPEN.back) continue;
        // Aynı yandan en kısa dönüşle; önü mobilyaya gelecekse biraz daha ya da öteki yana.
        const room = (v) => (C.statics ?? []).every((o) => Math.hypot(L.x + Math.sin(v) * 0.5 - o.x, L.z + Math.cos(v) * 0.5 - o.z) > o.r), k = Math.sign(off) * (a.shape ? 1.3 : 1), goal = [1, 0.4, -1].map((q) => az + k * q * OPEN.turned).find(room) ?? az + k * OPEN.turned, f = { t, kind: 'angle', value: goal, body: 1, stage: true };
        put(f); made.push(f); open = true; t += 0.9;
      }
      for (const x of back) delete x.faced;
    }
    // Birini dinlerken (motorun bakışı) sırtı seyirciye dönük tepki veren: gülmeden, alkışlamadan, düşünmeden önce kameraya üç çeyrek açılır, bakışı o süre bırakır. Yazılmış yön ve bakış kazanır.
    const G = (a.gaze0 ??= a.gaze); if (G?.length) { let gz = G; for (const x of a.acts) {
      if (!STAGED.has(x.type) || x.t1 - x.t0 < OPEN.act || x.at || a.lines.some((l) => l.start < x.t1 && l.end > x.t0) || a.moves.some((m) => m.t0 - (m.pre || TURN_LEAD) < x.t1 && m.t1 > x.t0 - 0.05)) continue;
      const tm = lerp(x.t0, x.t1, 0.5), g = gz.findLast((q) => q.t <= tm), s = C.shots.findLast((q) => tm >= q.t - 1e-6); if (!s || g?.to == null || g.to === 'camera' || g.stage || !visibleAt(a, tm) || a.sits.findLast(([q]) => q <= tm)?.[1]) continue;
      const S = parseShot(s.spec, C.names); if (S.frame !== 'all' && S.frame !== 'group') continue;
      const t0 = Math.max(C.start, x.t0 - 0.12), L = locate(a, tm), az = deg(S.az ?? 0), P = facing(C, a, n, L, tm, null), off = wrap(P.yaw + P.head - az); if (Math.abs(off) < 1.75 || a.faces.some((f) => f.t > t0 - 0.05 && f.t < x.t1)) continue;
      const room = (v) => (C.statics ?? []).every((o) => Math.hypot(L.x + Math.sin(v) * 0.5 - o.x, L.z + Math.cos(v) * 0.5 - o.z) > o.r), k = Math.sign(off) * (a.shape ? 1.3 : 1), goal = [1, 0.4, -1].map((q) => az + k * q * OPEN.turned).find(room) ?? az + k * OPEN.turned, f = { t: t0, kind: 'angle', value: goal, body: 1, stage: true };
      put(f); made.push(f); const held = gz.filter((q) => q.t > t0 && q.t < x.t1 - 0.05).at(-1) ?? (C.end - x.t1 > 1 ? g : null); /* tepki bitince konuşana döner; sahne biterken dönmez */ gz = [...gz.filter((q) => !(q.t > t0 - 1e-6 && q.t < x.t1 - 0.05)), { t: t0, to: null, stage: true }, ...(held?.to != null ? [{ ...held, t: x.t1 }] : [])].sort((p, q) => p.t - q.t); a.gaze = gz;
    } made.sort((p, q) => p.t - q.t); }
    if (made.length !== old.length || made.some((f, i) => Math.abs(f.t - old[i].t) > 1e-6 || f.kind !== old[i].kind || (f.kind === 'angle' && Math.abs(f.value - old[i].value) > 1e-6))) changed = true;
  }
  return changed;
}
/** Oturağın yerde kapladığı daireler (birim). Kütük uzundur: yan yana daireler. Ölçüler createSeat ile aynıdır. */
export function seatCircles(E) {
  const r = Math.max(0.24, E.w * 0.72), sx = Math.sin(E.yaw), cz = Math.cos(E.yaw), b = E.kind === 'rock' ? 0.16 : 0.1, x = E.x - sx * b, z = E.z - cz * b, name = `the ${E.kind}`;
  if (E.kind !== 'log') return [{ x, z, r: E.kind === 'rock' ? r * 1.6 : r * 1.15, name }];
  const half = Math.max(1.25, E.w * 3.1) / 2, rad = E.h * 0.54, n = Math.max(2, Math.ceil((half * 2) / rad)), out = [];
  for (let i = 0; i < n; i++) { const u = lerp(-half + rad * 0.5, half - rad * 0.5, i / (n - 1)); out.push({ x: x + cz * u, z: z - sx * u, r: rad, name }); }
  return out;
}
/**
 * Bir oyuncunun t anında yerde kapladığı daireler. İki ayaklı tek dairedir; dört ayaklının başı öne, gövdesi arkaya uzanır: yönüyle birlikte üç daire.
 */
export function bodyCircles(C, n, t) {
  const p = standsAt(C, n, t), a = C.actors[n], r = girth(a);
  if (!p || !r) return [];
  if (!a.shape) return [{ x: p.x, z: p.z, r, name: n }];
  const y = facing(C, a, n, locate(a, t), t, null).yaw, s = a.shape, still = !a.moves.some((m) => t > m.t0 + Math.max(0.05, (m.hold ?? 0) * (m.t1 - m.t0)) && t < m.t1 - 0.05) && !a.acts.some((x) => (x.type === 'eat' || x.type === 'sleep') && t > x.t0 && t < x.t1), yw = (q) => facing(C, a, n, locate(a, q), q, null).yaw, c = y + (still ? ((u) => quadCheatMean(u, u + wrap(yw(t + 0.17) - u)))(yw(t - 0.17)) /* pozdaki gibi zamanda yumuşatılır: yön eşiği geçerken gövde tek anda öbür yana savrulmaz */ : 0);
  // Kameraya bakan hayvanın gövdesi, başı yerinde kalarak üç çeyreğe açılır (quadCheat): sağrısı yönünün arkasında değil, yandadır. Sayılmayınca inek, yanında duranın içinde duruyordu.
  const hx = p.x + (Math.sin(y) - Math.sin(c)) * s.head, hz = p.z + (Math.cos(y) - Math.cos(c)) * s.head, at = (d, q) => ({ x: hx + Math.sin(c) * d, z: hz + Math.cos(c) * d, r: q, name: n });
  return [at(s.nose - s.headR * 0.75, s.headR * 0.75), at(s.head, s.headR), at((s.head - s.tail) / 2 - s.bodyR * 0.3, s.bodyR), at(-s.tail + s.bodyR * 0.8, s.bodyR), at((s.head + ((s.head - s.tail) / 2 - s.bodyR * 0.3)) / 2, s.bodyR * 0.85) /* göğüs: başla gövdenin arası boş değildir */];
}
const round2 = (v) => +v.toFixed(2);
/**
 * Birinin yanına giden (`walk` … `then`: kişi) yazılan yere ancak uzun bir dolanmayla varıyorsa ya da orada aralarında eşya kalıyorsa (tezgâh, masa, sandalyenin arkası), kişinin
 * çevresinde aynı uzaklıkta, yolu kısa ve arası açık bir yer seçer. Oturana önünden ya da yanından yaklaşılır. Yazılan yer iyiyse null. Saf.
 */
function besideMate(C, m, b, goal, { obs, spots, S, wet }) {
  const q = bodyAt(b, m.t1), chair = resting(b, m.t1).seat, d0 = Math.hypot(goal[0] - q.x, goal[1] - q.z); if (d0 > 2.6) return null;
  const own = (o) => chair && Math.hypot(o.x - chair.x, o.z - chair.z) < 0.35, open = ([x, z]) => S.every((o) => own(o) || Math.hypot(o.x - q.x, o.z - q.z) < o.r || Math.hypot(o.x - x, o.z - z) < o.r || segGap(o, q, { x, z }) > o.r * 0.8);
  const direct = Math.hypot(m.to[0] - m.from[0], m.to[1] - m.from[1]), here = freeSpot(goal, m.from, spots, wet), cost = (p) => { const w = walkPath(m.from, p, { obs, wet }); return w.blocked ? 1e3 : w.len; };
  const strayed = here ? Math.hypot(here[0] - goal[0], here[1] - goal[1]) : 9; if (here && strayed < 0.6 && open(here) && cost(here) <= direct * 1.6 + 1) return null;
  const free = (x, z) => !wet?.(x, z) && spots.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r), want = clamp(d0, 1.1, 1.5); let best = null, bs = here && strayed < 0.6 && open(here) ? cost(here) - 0.5 : 1e3;
  for (const R of [want, want - 0.25, want + 0.3]) for (let k = 0; k < 24; k++) {
    const g = (k / 24) * Math.PI * 2, p = [round2(q.x + Math.sin(g) * R), round2(q.z + Math.cos(g) * R)]; if (!free(...p) || !open(p)) continue;
    const back = chair ? Math.max(0, Math.abs(wrap(g - chair.yaw)) - 1.75) * 3 : 0, v = cost(p) + back + Math.abs(R - want) * 2; if (v < bs - 1e-6) { bs = v; best = p; }
  }
  return best;
}
/** o noktasının a–b doğru parçasına uzaklığı. */
const segGap = (o, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, u = clamp(((o.x - a.x) * dx + (o.z - a.z) * dz) / (dx * dx + dz * dz || 1)); return Math.hypot(a.x + dx * u - o.x, a.z + dz * u - o.z); };
/**
 * Yürüyüşlerin yolları: her yürüyen, başlangıç yönünden hedefe dönerek çıkar; öteki oyuncuların, yerde duran eşyanın, dekorun ve
 * (dünyada) gövdelerle suyun çevresinden dolaşır. Bir engelin içine düşen hedef en yakın boş yere alınır ve uyarı yazılır.
 * statics: { obstacles: [{ x, z, r, name }], wet(x, z) } kurulumda ölçülen dekor. Süreler ve adım sayıları değişmez; yeniden çağrılabilir.
 */
function planWalks(C, { obstacles = [], wet = null } = {}) {
  const A = C.actors, seats = (C.seats ?? []).flatMap((E) => seatCircles(E).map((o) => ({ ...o, feet: E.feet, own: E.who }))), S = [...C.obstacles, ...obstacles, ...seats];
  for (const n of C.names) for (const m of A[n].moves) { m.t00 ??= m.t0; m.t10 ??= m.t1; m.endT ??= m.end?.t; m.t0 = m.t00; m.t1 = m.t10; if (m.end) m.end.t = m.endT; m.bow = 0; m.flip = false; m.laid = false; } // yol veren yürüyüş (giveWay) yazıldığı ana döner
  const list = C.names.flatMap((n) => A[n].moves.map((m, i) => ({ n, m, i }))).sort((p, q) => p.m.t0 - q.m.t0);
  C.warnings = [...(C.early ?? [])]; // derlemenin uyarıları yol planı yenilenince silinmez
  if (!list.length) return;
  for (const { m } of list) { m.src ??= [...m.from]; m.from = [...m.src]; m.to = m.aside ? [round2(m.goal[0] + m.aside[0]), round2(m.goal[1] + m.aside[1])] : [...m.goal]; m.path = walkPath(m.from, m.to); m.pre = 0; m.pivot = 0; m.te = m.t0; m.chain = false; m.sign = m.endSign = m.rel = m.relEnd = 0; m.hold = m.wind; m.swing = m.endSwing = 0; }
  const say = (m, text) => C.warnings.push(`Screenplay${C.label}, step ${m.step + 1}: ${text}`);
  for (const { n, m, i } of list) {
    const a = A[n], prev = a.moves[i - 1], me = girth(a);
    if (!prev && a.start0) m.from = [...a.start]; // sahnenin başında yana açılmış duruyor (planSpread)
    if (prev && Math.hypot(prev.goal[0] - m.src[0], prev.goal[1] - m.src[1]) < 1e-6) m.from = [...prev.to];
    if (m.tail) { const lm = m.tail.m, h = lm.path && lm.path.len > 1e-3 ? pathHeading(lm.path, 1) : lm.dir; m.to = slotOf(lm.to, h, m.tail.side, m.tail.gap); if (m.tail.along) m.end.value = h; } // peşinden giden: liderin gerçekten vardığı yerin yanı ya da arkası (lider önce planlanır: daha erken yola çıkar)
    const goal = [...m.to];
    // Yoldaki şeyler: duran oyuncular ve eşyalar; aynı anda yürüyen biri, yolların en çok yaklaştığı yerde engeldir.
    const obs = S.map((o) => ({ ...o, r: o.r + me * 0.8 })), spots = S.filter((o) => !(o.own === n && Math.hypot(o.feet[0] - goal[0], o.feet[1] - goal[1]) < 0.3)).map((o) => ({ ...o, r: o.r + me * 0.4 })); // kendi oturağının önü boş yerdir
    for (const b of C.names) {
      const rb = girth(A[b]);
      if (b === n || !rb || a.holds.some(([t, h]) => h === b && t <= m.t1 + 1.5 && t >= m.t0 - 0.01)) continue; // yanına gidip alacağı eşya engel değildir
      if (A[b].moves.some((x) => x.tail?.m === m)) { // bu yürüyüşte peşinden gelen engel değildir: yerini o lidere göre seçer. Yolun önünde duruyorsa (lider geri dönüyor) çevresinden geçilir
        const q = standsAt(C, b, m.t0), dx = m.to[0] - m.from[0], dz = m.to[1] - m.from[1], l = Math.hypot(dx, dz), R = a.shape || A[b].shape ? (A[b].shape ? A[b].shape.bodyR * 1.3 : rb) + (a.shape ? a.shape.bodyR * 1.1 : me) : 0;
        if (q && R && l > 0.5) { const f = ((q.x - m.from[0]) * dx + (q.z - m.from[1]) * dz) / l, s = Math.abs((q.x - m.from[0]) * dz - (q.z - m.from[1]) * dx) / l; if (f > 0.15 && f < l - 0.1 && s < R) for (const c of A[b].shape ? bodyCircles(C, b, m.t0) : [{ ...q, r: rb }]) obs.push({ x: c.x, z: c.z, r: c.r + (a.shape ? a.shape.bodyR * 1.1 : me), name: b }); }
        continue;
      }
      const moves = A[b].moves.some((x) => x.t0 < m.t1 && x.t1 > m.t0), last = standsAt(C, b, m.t1), R = (me + rb) * (A[b].isProp ? 0.9 : 1.02);
      let at = null;
      if (!moves) at = last ?? standsAt(C, b, m.t0);
      else { let best = R; for (let k = 0; k <= 20; k++) { const t = lerp(m.t0, m.t1, k / 20), p = standsAt(C, b, t), q = locate(a, t); if (!p) continue; const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < best) { best = d; at = p; } } }
      if (at) obs.push({ x: at.x, z: at.z, r: R, name: b });
      if (at && !moves && !A[b].isProp && A[b].shape) for (const c of bodyCircles(C, b, m.t0)) obs.push({ x: c.x, z: c.z, r: c.r + (a.shape ? a.shape.bodyR * 1.1 : me * 0.8), name: b }); // duran hayvan uzundur: başı ve sağrısı da yolun dışında kalır
      if (m.pal === b) continue; // peşinden gittiği ya da okşayacağı kişi: yanında durmak içindir, yeri ölçüyle seçilmiştir
      if (last) spots.push({ x: last.x, z: last.z, r: R * (A[b].isProp ? 0.45 : 0.66), name: b });
      // Hayvanın burnu ve sağrısı merkezinden uzaktadır: varışta burun buruna girmesin.
      if (last && !A[b].isProp && (a.shape || A[b].shape)) for (const c of bodyCircles(C, b, m.t1 + 0.6)) spots.push({ x: c.x, z: c.z, r: c.r + noseGap(C, a, n, m, b), name: b });
    }
    const mate = m.end?.kind === 'actor' && !m.tail && !m.pal && !m.auto && !a.isProp ? A[m.end.value] : null;
    if (mate && !mate.isProp && visibleAt(mate, m.t1) && !mate.moves.some((x) => x.t0 < m.t1 + 0.3 && x.t1 > m.t0)) { const near = besideMate(C, m, mate, goal, { obs, spots, S, wet }); if (near) { goal[0] = near[0]; goal[1] = near[1]; m.to = [...near]; } }
    const spot = freeSpot(goal, m.from, spots, wet); let moved = null;
    if (!spot) say(m, `${n} has no free place to stand near [${goal.map((v) => +v.toFixed(2)).join(', ')}]`);
    else if (spot[0] !== goal[0] || spot[1] !== goal[1]) {
      const by = spots.filter((o) => Math.hypot(o.x - goal[0], o.z - goal[1]) < o.r).map((o) => o.name ?? 'the set')[0] ?? 'water';
      if (!m.tail && !m.pal && !m.auto) moved = `${n} cannot stand at [${goal.map(round2).join(', ')}]: ${by} is there. Moved to [${spot.map(round2).join(', ')}]`; // peşinden gidenin yerini yazar seçmedi: sessizce kayar
      m.to = spot;
    }
    const notes = [], spots0 = S.map((o) => ({ ...o, r: o.r + me * 0.8 })), lay = () => { // yolu, dönüşü ve adımları kurar; yol verirken (giveWay) başka zaman ve yerle yeniden çağrılır
    notes.length = 0; const len = m.t1 - m.t0;
    m.path = walkPath(m.from, m.to, { obs, wet });
    if (m.path.len < 1e-3) { m.dir = 0; return; }
    // Dönüş: gövde, ayaklar yola çıkmadan yolun ilk yönüne varır. Önceki eylemden hemen sonra dönüşün kalanı yürüyüşün başında, yerinde adımlarla yapılır.
    m.chain = !!prev && m.t0 - prev.t1 < 0.35;
    m.pre = Math.max(0, Math.min(m.chain ? Math.max(0.05, m.t0 - prev.t1) : m.lead ?? TURN_LEAD, m.t0 - C.start));
    let F = facing(C, a, n, locate(a, m.t0 - m.pre), m.t0 - m.pre, null);
    const who = a.spec.kind === 'person' && !m.legacy, pace = who ? a.spec.age === 'elder' ? 0.32 : a.spec.age === 'child' || a.spec.age === 'toddler' ? 0.22 : 0.26 : isToon(a) && !m.legacy ? 0.24 : 0.2; // gövdenin dönüşü (sn/radyan): insan 180°'yi yarım saniyede dönmez, yaşlı ağır döner
    m.keep = 0; m.back = TURN_BACK;
    if (who || (isToon(a) && !m.legacy && !m.run)) { // boştaysa dönmeye daha erken başlar: son repliği ve eylemi bitmeden değil
      const d = Math.abs(wrap(Math.atan2(m.to[0] - m.from[0], m.to[1] - m.from[1]) - F.yaw)), idle = m.t0 - Math.max(C.start, prev ? prev.t1 + 0.05 : C.start, ...a.acts.filter((x) => x.t0 < m.t0 - 0.01).map((x) => Math.min(m.t0, x.t1)), ...a.lines.filter((l) => l.start < m.t0 - 0.01).map((l) => Math.min(m.t0, l.end)));
      const pre = Math.max(m.pre, Math.min(m.pre + pace * Math.max(0, d - 0.6), idle)); if (pre > m.pre + 1e-3) { m.pre = pre; F = facing(C, a, n, locate(a, m.t0 - m.pre), m.t0 - m.pre, null); }
    }
    if (!a.isProp) m.path = walkPath(m.from, m.to, { obs, wet, heading: F.yaw, flip: m.flip });
    if (m.bow) m.path = bowPath(m.path, m.bow, { obs: spots0, wet }) ?? m.path;
    if (a.leg?.quad && !m.legacy && !m.path.straight) m.path.chord = clamp(Math.max((m.path.len / len) * 0.12 /* koşan hayvan, köşeyi zamanda yumuşatarak döner (iki ayaklı kısa gövdesiyle hemen döner) */, a.leg?.quad ? 0.32 * (a.spec.scale ?? 1) : 0, a.shape && isBeast(a.spec) ? (a.shape.nose + a.shape.tail) * 0.3 : 0), 0.16, 0.7);
    if (m.path.blocked) notes.push(`${n} finds no way to [${m.to.map(round2).join(', ')}] and walks straight through`);
    else if (m.path.len > (m.timed ?? m.dist) * 1.6 + 1) notes.push(`${n} has to go a long way round to [${m.to.map(round2).join(', ')}] (${m.path.len.toFixed(1)} instead of ${m.dist.toFixed(1)} units) and hurries; give the walk a "for"`);
    const first = pathHeading(m.path, 0), near = wrap(first - F.yaw), turn = m.flip && Math.abs(near) > FLIP ? near - Math.sign(near) * Math.PI * 2 : near /* öteki yandan döner (giveWay) */, tq = a.shape && isBeast(a.spec) && !m.fixed /* süresi yazılmış yürüyüşten dönüşe pay alınmaz: kalan yolu koşturmasın */ ? turnSlow(a) : 1, need = (0.14 + pace * Math.abs(turn)) * tq;
    m.dir = first; m.sign = Math.sign(turn) || 1; m.rel = turn;
    m.pivot = Math.abs(turn) < 0.12 || a.isProp ? 0 : clamp(need - m.pre, 0, Math.min(0.5 * Math.sqrt(tq), len * 0.36));
    m.hold = Math.max(m.pivot / len, m.wind); m.te = m.t0 + Math.max(m.pivot, 0.02);
    if (a.spec.kind === 'person' && !m.run && !m.legacy) { m.ramp0 ??= m.ramp; m.ramp = Math.min(m.ramp0, 0.34 * (1 - m.hold)); } /* bir iki adımlık yolda hızlanma ve yavaşlama yolun tamamını yiyordu: tepe hızı ortalamanın iki katına çıkıyor, ayak dört karede savruluyordu */
    m.swing = a.isProp ? 0 : clamp((Math.abs(turn) - 0.5) / 0.9);
    // Adım sayısı gerçek yolun uzunluğundan çıkar: engelin çevresinden dolanan, adımını uzatmaz, daha çok adım atar. Adım sesleri aşağıda bu sayıyla yeniden kurulur.
    if (a.leg?.quad) {
      const qg = (m.qg0 ??= m.quadGait), h = m.hold, peak = 1 / ((1 - h) * (1 - clamp(m.ramp / (1 - h), 0.02, 0.5))); let st = quadStride(m.path.len, len, qg, a.leg); m.quadGait = qg;
      if (!m.legacy && qg === 'trot' && ((st.steps / 2) * peak) / len > 4.2) { m.quadGait = 'gallop'; st = quadStride(m.path.len, len, 'gallop', a.leg); } // yolun ortasındaki hızı tırısa fazla gelen dörtnala kalkar: ortalama hıza bakınca geri dönerken geciken hayvan saniyede altı döngüyle tırıs gidiyor, pati iki karede yarım boy savruluyordu
      Object.assign(m, st);
    } else if (a.leg) Object.assign(m, bipedStride(m.path.len, m.t1 - m.t0, m.gait, a.leg));
    const E = (m.legacy ? facing : standing /* sıradaki yürüyüşün yönü sayılmaz: hayvanda o da okununca durduğu yerde bir tam tur atıyordu */)(C, a, n, locate(a, m.t1 + TURN_BACK), m.t1 + TURN_BACK + 0.05, null), back = wrap(E.yaw - pathHeading(m.path, 1));
    m.endSign = -Math.sign(back) || 1; m.relEnd = -back; m.endSwing = a.isProp ? 0 : clamp((Math.abs(back) - 0.6) / 0.9);
    const toon = isToon(a) && !m.legacy; if (!toon && !m.legacy && a.shape && isBeast(a.spec)) m.back = quadBack(a, back); /* hayvan da durunca arkasına 0,42 saniyede dönmez */
    if (who || toon) { m.back = Math.max(TURN_BACK, 0.12 + pace * Math.abs(back));
      // Birkaç karışlık yer değiştirmede kimse yola dönüp geri dönmez: yüzü neredeyse, oradan yana ya da geriye adım atar. Vardığı yerde zaten yola dönük duracaksa (yerdeki eşyaya yaklaşmak) döner.
      const tall = toon ? 2 * (a.spec.scale ?? 1) : (a.seatDims ??= personSeat(a.spec)).H, r = Math.abs(turn), D = m.path.len / tall; if (!m.run && !a.spec.aid && m.steps <= 3 && Math.abs(back) > 0.9 && r > 0.35 && (m.backs || Math.abs(wrap(E.yaw - F.yaw)) < 0.9)) m.keep = m.backs ? 1 : r > 2 ? (D < (toon ? 0.66 : 0.46) ? 1 : 0) : D < 0.30 ? 0.8 : D < 0.46 ? 0.5 : 0;
      if (m.keep) { m.relEnd = m.rel + wrap(m.relEnd - m.rel); m.pivot = 0; m.hold = m.wind; m.te = m.t0 + 0.24 * Math.min(1, len); m.swing = m.endSwing = 0; m.pre = Math.min(m.pre, TURN_LEAD); } }
    };
    lay(); m.laid = true;
    if (!a.isProp && !m.legacy && m.door == null && m.path.len > 1e-3) moved = giveWay(C, n, i, lay, { spots, wet }) ?? moved;
    if (moved) say(m, moved);
    for (const q of notes) say(m, q);
  }
  for (const n of C.names) planFew(A[n]);
  stepSounds(C);
}
/**
 * Yol verme: biri dört ayaklı olan iki oyuncu yürürken, koşarken ya da dururken iç içe geçecekse, sonra planlanan yürüyüş kendini uydurur: biraz geç çıkar (önündekini bekler), yolunu yana eğer,
 * peşinden gidiyorsa aralığını açar ya da öteki yana geçer, yazılmış bir yere gidiyorsa az beride durur. Gövdeler bodyCircles ile ölçülür (burun, baş, gövde, sağrı); yolların en yakın anına
 * tek daire koymak uzun gövdeyi ve aynı yöne koşan ikiliyi görmüyordu. Değme yoksa hiçbir şey değişmez. Baştan iç içe yazılmış oyuncuların payı sayılmaz. Saf: aynı senaryo, aynı yol.
 */
function giveWay(C, n, i, lay, { spots, wet }) {
  const A = C.actors, a = A[n], m = a.moves[i], DT = 0.1, t0 = m.t0 - m.pre, next = a.moves[i + 1]?.t00 ?? Infinity, t1 = Math.min(C.end, next, m.t10 + Math.max(m.back ?? 0, TURN_BACK) + 0.6 + (a.leg?.quad ? 0.8 : 0) /* geç çıkan, durduktan sonraki dönüşünü de geç yapar */), len0 = m.t10 - m.t00;
  const near = (x, b) => x.t0 < t1 + 0.6 && x.t1 > m.t0 + 0.05 /* az önce biten temas (okşayıp yürüyen) yol vermeye engel değildir */ && [x.arg, x.with, x.who, x.to, x.from].includes(b); // birbirine dokunan ikili (okşama, sarılma, verme) yakın durur
  const foes = C.names.filter((b) => b !== n && !A[b].isProp && A[b].spec.kind !== 'cutout' && (a.shape || A[b].shape) && !(m.pal === b && !m.tail) && !a.acts.some((x) => near(x, b)) && !A[b].acts.some((x) => near(x, n)));
  if (!foes.length) return;
  const ts = []; for (let t = t0; t <= t1 + 1e-6; t += DT) ts.push(t);
  // Vardıktan sonra durduğu yerde dönecek olan (bak, söyle): uzun gövdenin burnu ve sağrısı yanındakinin içinden geçmesin diye o dönüşler de ölçülür; ikisinden biri yeniden yürüyene kadar.
  if (!m.tail && !m.pal) for (const k of [n, ...foes]) { const to = Math.min(C.end - 0.1, next, ...foes.flatMap((b) => A[b].moves.filter((x) => x.t0 > t1).map((x) => x.t0))); for (const e of A[k].shape ? A[k].faces : []) if (e.t > t1 - 0.3 && e.t < to) for (let t = Math.max(ts.at(-1) + DT, e.t + 0.3); t <= Math.min(to, e.t + 1.9); t += DT * 2) ts.push(t); }
  const body = (k, t) => { const q = bodyCircles(C, k, t); return A[k].shape ? q : q.map((c) => ({ ...c, r: c.r * (t > m.t1 - 0.1 && !m.tail ? 1 : 0.88) })); }; // ayakta duranın gövdesi, yol payı da taşıyan dairesinden dardır
  // Ötekilerin gövdeleri: henüz planlanmamış bir yürüyüşün başladığı andan sonrası bilinmez (o yürüyüş sırası gelince kendi yol verir).
  const B = foes.map((b) => { const open = Math.min(Infinity, ...A[b].moves.filter((x) => !x.laid).map((x) => x.t0)); const led = A[b].moves.some((x) => x.tail?.m === m), at = led && A[b].shape ? standsAt(C, b, t0) : null, still = led ? [...body(b, t0), ...(at ? [{ x: at.x, z: at.z, r: (A[b].shape.nose + A[b].shape.tail) * 0.4 /* kalkarken döner: burnu ve sağrısı yana savrulur */ }] : [])] : []; /* geri dönen lider, peşindekinin durduğu yerden geçmez: o daha yeni kalkıyordur */ return ts.map((t) => (t > open + 0.05 ? (led && t < lerp(t0, m.t10, 0.7) ? still : []) : body(b, t))); });
  // Liderin sıradaki yürüyüşü: uzun gövdeli lider durduğu yerde dönerken burnu ve sağrısı bir yay süpürür, ardından peşindekinin durduğu yerden geçebilir (yana ya da geriye gidiyorsa).
  // Peşindeki varışta o yayın ve yolun dışında durur: süpürülecek yer, varıştan sonra dolu sayılır. Paya peşindekinin kendi dönüşü de girer.
  if (m.tail) {
    const j = foes.indexOf(m.tail.who), L = A[m.tail.who], lm = m.tail.m, nx = L.moves[L.moves.indexOf(lm) + 1];
    if (j >= 0 && nx && !nx.laid && !nx.door && nx.t00 < next + 0.5) {
      const tq = Math.max(lm.t1 + 0.02, nx.t00 - 0.05), q = standsAt(C, m.tail.who, tq), dx = q ? nx.goal[0] - q.x : 0, dz = q ? nx.goal[1] - q.z : 0, far = Math.hypot(dx, dz);
      if (far > 0.3) {
        const y0 = facing(C, L, m.tail.who, locate(L, tq), tq, null).yaw, turn = wrap(Math.atan2(dx, dz) - y0), N = Math.abs(turn) > 0.5 ? Math.ceil(Math.abs(turn) / 0.3) : 0, sweep = [], s = L.shape, own = a.shape ? 0.5 * (a.shape.nose - a.shape.bodyR) : 0, R = s ? s.bodyR : girth(L) * 0.88;
        for (let k = 1; s && k <= N; k++) { const y = y0 + (turn * k) / N, at = (d, r) => sweep.push({ x: q.x + Math.sin(y) * d, z: q.z + Math.cos(y) * d, r: r + own }); at(s.nose - s.headR * 0.75, s.headR * 0.75); at(s.head, s.headR); at(-s.tail + s.bodyR * 0.8, s.bodyR); }
        for (let d = R; d < Math.min(far, 2.5); d += R) sweep.push({ x: q.x + (dx / far) * d, z: q.z + (dz / far) * d, r: R });
        ts.forEach((t, k) => { if (t > m.t10 + 0.05) B[j][k] = [...B[j][k], ...sweep]; });
      }
    }
  }
  const deep = (P, Q) => { let v = 0; for (const p of P) for (const q of Q) { const d = p.r + q.r - Math.hypot(p.x - q.x, p.z - q.z); if (d > 0) v = Math.max(v, d / (2 * Math.min(p.r, q.r))); } return Math.min(1, v); };
  const P0 = body(n, t0), base = B.map((q) => deep(P0, q[0]));
  const cost = () => { C.turnSides = null; const o = { sum: 0, worst: 0, tail: 0 }; ts.forEach((t, k) => { const P = body(n, t); B.forEach((q, j) => { const v = Math.max(0, deep(P, q[k]) - Math.max(0.06, base[j] * (1 - (t - t0) / 1.2))); if (v) { o.sum += v; o.worst = Math.max(o.worst, v); if (t > m.t1 - 0.15) o.tail += v; } }); }); return o; };
  const v0 = m.path.len / len0, rel0 = Math.abs(m.rel), first = cost(); if (first.worst < (first.tail > 0 && !m.tail && !m.pal ? 0.07 : 0.14)) { C.turnSides = null; return; }
  const busy = Math.min(C.end - 0.2, next - 0.05, ...a.acts.filter((x) => x.t0 > m.t10 - 0.1).map((x) => x.t0 - 0.05), ...a.sits.filter(([s]) => s > m.t10 - 0.1).map(([s]) => s - 0.05), ...a.attach.filter((e) => e.t > m.t10 - 0.1).map((e) => e.t - 0.05)), room = Math.max(0, busy - m.t10), to0 = [...m.to], from = m.from, dir = Math.atan2(to0[0] - from[0], to0[1] - from[1]), dist = Math.hypot(to0[0] - from[0], to0[1] - from[1]);
  const use = (s) => { m.t0 = m.t00 + s.dt; m.t1 = m.t10 + Math.min(s.dt, room); if (m.end) m.end.t = m.endT + m.t1 - m.t10; m.bow = s.bow; m.flip = s.flip; m.to = [...s.to]; lay(); };
  const ends = [{ to: to0, p: 0 }], add = (q, p) => { const f = freeSpot(q, from, spots.filter((o) => !foes.includes(o.name)), wet, 0.4); if (f && Math.hypot(f[0] - from[0], f[1] - from[1]) > 0.1) ends.push({ to: f, p }); };
  if (m.tail) {
    const lm = m.tail.m, h = lm.path?.len > 1e-3 ? pathHeading(lm.path, 1) : lm.dir, L = A[m.tail.who], other = m.tail.side === 'left' ? 'right' : 'left';
    for (const k of [1.3, 1.65, 2.1]) add(slotOf(lm.to, h, m.tail.side, m.tail.gap * k), 0.15 * k);
    if (m.tail.side === 'behind') for (const q of [-0.5, 0.5, -0.9, 0.9]) add(slotOf(lm.to, h + q, 'behind', m.tail.gap * 1.1), 0.1 + Math.abs(q) * 0.2);
    else for (const q of [-0.5, 0.5, -0.9, 0.9]) for (const k of [1, 1.3]) add(slotOf(lm.to, h + q, m.tail.side, m.tail.gap * k), 0.15 * k + Math.abs(q) * 0.25); // yanının biraz önü ya da arkası
    if (m.tail.free) { for (const k of [1, 1.3]) add(slotOf(lm.to, h, other, m.tail.gap * k), 0.3 * k); const g = followGap(a, L, 'behind', null); for (const q of [0, -0.5, 0.5]) add(slotOf(lm.to, h + q, 'behind', g), 0.45 + Math.abs(q) * 0.1); }
  } else if ((a.shape || a.leg /* insan da hayvanın burnuna ya da sağrısına değecek yerin az berisinde durur */) && !m.pal && !m.auto && !m.door && !m.backs && first.tail > 0 && !a.acts.some((x) => x.prop && x.t0 > m.t10 - 0.2 && x.t0 < m.t10 + 1.5)) for (const back of [0, 0.3, 0.6, 1, 1.4, 1.9]) for (const side of [0, 0.45, -0.45, 0.9, -0.9]) if ((back || side) && back < dist * 0.6) add([to0[0] - Math.sin(dir) * back + Math.cos(dir) * side, to0[1] - Math.cos(dir) * back - Math.sin(dir) * side], 0.3 + 0.35 * Math.hypot(back, side));
  const slots = []; for (const dt of [0, 0.25, 0.5, 0.8, 1.1]) if (len0 + Math.min(dt, room) - dt >= len0 * (a.leg?.quad ? 0.74 : 0.85)) for (const bow of dist > 0.8 ? [0, 0.25, -0.25, 0.45, -0.45, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7] : [0]) slots.push({ dt, bow, flip: false, p: dt * 0.3 + Math.abs(bow) * 0.22 });
  if (rel0 > FLIP) for (const q of slots.filter((s) => Math.abs(s.bow) < 0.5)) slots.push({ ...q, flip: true, p: q.p + 0.12 }); // geri dönen, yanındakinin olmadığı yandan döner
  let best = { dt: 0, bow: 0, flip: false, to: to0, pe: 0, ps: 0, v: first.sum, worst: first.worst };
  const tryOut = (s) => { if (s.pe + s.ps >= best.v) return; use(s); if (s.bow && !m.path.arc) return; const c = cost(), v = c.sum + s.pe + s.ps + 2 * Math.max(0, m.path.len / (m.t1 - m.t0) / v0 - 1.12) + 0.5 * Math.max(0, Math.abs(m.rel) - Math.max(rel0, s.flip ? 3.6 : 0) - 0.15) /* koşturan ve daha çok döndüren çözüm son çaredir */; if (v < best.v - 0.02) best = { ...s, v, worst: c.worst }; };
  for (let r = 0; r < 2 && best.worst > 0.02; r++) { const b = best; for (const e of ends) tryOut({ ...b, to: e.to, pe: e.p }); const c = best; for (const q of slots) tryOut({ ...c, dt: q.dt, bow: q.bow, flip: q.flip, ps: q.p }); }
  use(best); C.turnSides = null;
  if (!m.tail && !m.pal && !m.auto && Math.hypot(best.to[0] - to0[0], best.to[1] - to0[1]) > 0.05) { const by = foes.find((b, j) => B[j].at(-1).some((c) => Math.hypot(c.x - to0[0], c.z - to0[1]) < c.r + (a.shape?.nose ?? girth(a)))) ?? foes[0]; return `${n} cannot stand at [${m.goal.map((v) => +v.toFixed(2)).join(', ')}]: ${by} is there. Moved to [${best.to.map((v) => +v.toFixed(2)).join(', ')}]`; }
  return null;
}
/**
 * Kısa yer değiştirme (insan, en çok üç adım): yürüyüş döngüsü değil, ayak ayak adım. Döngü yarıda başlayıp yarıda bittiği için ayak bir iki karede yerine çekiliyor, diz bir karede 40° açılıp
 * kapanıyordu. Burada gövdenin yolu aynı kalır; gidilen yandaki ayak önce kalkar, öteki izler ve yanına gelir (bkz. motion.js → stepGrid, footfalls). Yazar: m.few ve a.grid.
 */
function planFew(a) {
  a.grid = null; const toon = isToon(a); if ((a.spec.kind !== 'person' && !toon) || a.spec.aid || !a.moves.length) return; const list = [];
  a.moves.forEach((m, i) => {
    m.few = null; if (m.legacy || m.run || !m.path || m.path.len < 1e-3 || !(m.steps <= (a.spec.age === 'toddler' ? 6 : 3)) || GAITS[m.gait]?.hop) return;
    const next = a.moves[i + 1]?.t0 ?? Infinity, sit = a.sits.reduce((v, [s]) => (s >= m.t1 - 0.05 ? Math.min(v, s) : v), Infinity), len = m.t1 - m.t0, ts = Math.max(a.moves[i - 1]?.few?.te ?? a.moves[i - 1]?.t1 ?? -1e9, m.t0 + Math.max(m.hold * len * 0.7, 0) - 0.06), n = m.steps + 1, te = Math.max(m.t1, Math.min(m.t1 + 0.24, next, sit));
    list.push((m.few = { ts, te, n, side: Math.abs(Math.sin(m.rel ?? 0)) > 0.3 ? (Math.sin(m.rel) > 0 ? 0 : 1) : hash2(a.seed, i * 1.7) < 0.5 ? 0 : 1, m }));
  });
  if (list.length) a.grid = stepGrid(list, toon ? 0.24 : 0.26); // çizgi karakterin bacağı kısa, adımı çabuktur
}
/** Adım sesleri ayağın yere değdiği anlara oturur (iki ayaklıda her adım, dört ayaklıda her ayak çifti). Yollar yeniden planlanınca eskileri silinir. */
function stepSounds(C) {
  const A = C.actors, keep = C.sfx.filter((s) => !s.walk); C.sfx.length = 0; C.sfx.push(...keep);
  for (const n of C.names) if (!seated(A[n].spec)) for (const m of A[n].moves) if (m.few) { const G = A[n].grid, s = G.few.find((f) => f.m === m).s; for (let k = 1; k <= m.few.n; k++) C.sfx.push({ t: G.time(s + k), type: 'step', walk: true }); } else for (let k = 0; k < m.steps; k++) {
    const e = m.legacy || A[n].leg.quad ? (k + 0.5) / m.steps : strideDist((k + 1 - m.duty) * Math.PI, m);
    if (m.gait === 'skip' && !A[n].leg?.quad && !m.legacy) { for (const u of [1 - HOP_A / 2, HOP_B - HOP_A / 2 + 1]) { const q = (k + u) / m.steps; if (q < 1) C.sfx.push({ t: m.t0 + travelInv(q, m.ramp, m.hold) * (m.t1 - m.t0), type: 'step', walk: true }); } continue; } C.sfx.push({ t: m.t0 + (m.legacy ? m.hold + e * (1 - m.hold) : travelInv(e, m.ramp, m.hold)) * (m.t1 - m.t0), type: 'step', walk: true });
  }
}
/**
 * İç içe geçenler: bir oyuncunun oturağın, dekorun, ağacın, yerdeki eşyanın ya da başka bir oyuncunun içinde durduğu ya da yürüdüğü anlar (en az 0,3 sn).
 * Yaklaşık dairelerle ölçülür; pay bırakılır ki değme ve sarılma sayılmasın. Döner: [{ who, by, t0, t1, walking }]. Saf: vithree lint okur.
 */
export function findClashes(C) {
  const DT = 0.1, open = new Map(), out = [], crew = C.names.filter((n) => !C.actors[n].isProp && C.actors[n].spec.kind !== 'cutout'), solid = C.names.filter((n) => C.actors[n].isProp && ['gift', 'ball'].includes(C.actors[n].spec.kind));
  const still = [...C.obstacles, ...(C.statics ?? []).filter((o) => o.name === 'a tree')], seats = C.seats.map((E) => ({ E, O: seatCircles(E) }));
  const busy = (n, t) => C.actors[n].acts.some((x) => ['hug', 'fall', 'jump'].includes(x.type) && t > x.t0 - 0.6 && t < x.t1 + 0.6) || (C.actors[n].naps ?? []).some((b) => t > b.t0 - 0.2 && t < b.t1 + 0.2);
  const hugs = new Set(C.names.flatMap((n) => C.actors[n].acts.filter((x) => x.type === 'hug').map((x) => [n, x.with ?? x.arg].sort().join('|')))); // sarılan ikili yakın durur: kusur değildir
  const hit = (P, O, k) => P.some((p) => O.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < (p.r + o.r) * k));
  const small = Object.fromEntries(crew.map((n) => [n, C.actors[n].spec.kind === 'person' && C.heights?.[n] ? clamp(C.heights[n] / 2.1, 0.55, 1) : 1])); // çocuk yetişkinden dardır: dairesi boyuyla küçülür (yetişkin ~2,1 birim); köpeğinin yanında duran çocuk onun içinde sayılmaz
  const steps = Math.floor((C.end - C.start) / DT);
  for (let i = 0; i <= steps + 1; i++) {
    const t = C.start + i * DT, now = new Set(), on = (who, by) => { const k = `${who}|${by}`; now.add(k); if (!open.has(k)) open.set(k, { who, by, t0: t }); };
    if (i <= steps) {
      const B = Object.fromEntries(crew.map((n) => [n, busy(n, t) ? [] : bodyCircles(C, n, t).map((c) => (small[n] < 1 ? { ...c, r: c.r * small[n] } : c))]));
      crew.forEach((n, a) => {
        const P = B[n]; if (!P.length) return;
        for (const m of crew.slice(a + 1)) { const q = C.actors[n].shape || C.actors[m].shape ? 0.72 : 0.6; if (!hugs.has([n, m].sort().join('|')) && hit(P, B[m], q)) on(n, m); }
        for (const { E, O } of seats) if (E.who !== n || !C.actors[n].sits.some(([s, v]) => v && t > s - 0.5)) { if (O.some((o) => P.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < o.r + p.r * 0.35))) on(n, O[0].name); }
        for (const o of still) if (P.some((p) => Math.hypot(p.x - o.x, p.z - o.z) < o.r * 0.7 + p.r * 0.2)) on(n, o.name);
        for (const g of solid) { const q = standsAt(C, g, t); if (q && !C.actors[n].seats?.length && !C.actors[n].acts.some((x) => x.prop === g && t > x.t0 - 0.3 && t < x.t1 + 0.3) /* eşyayı alan ya da koyan ona değer: kusur değil */ && P.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < (p.r + girth(C.actors[g])) * 0.48)) on(n, g); }
      });
    }
    for (const [k, e] of open) if (!now.has(k)) { open.delete(k); if (t - e.t0 >= 0.29) { const mid = (e.t0 + t) / 2; out.push({ ...e, t1: t, walking: [e.who, e.by].filter((n) => C.actors[n]?.moves.some((m) => mid > m.t0 && mid < m.t1)) }); } }
  }
  return out;
}
/** Yürüyüşü bitiren n'nin, b'ye bakan yanının merkezinden uzaklığı: b'ye dönecekse burnu, dönmeyecekse gövdesinin yarı eni. */
const noseGap = (C, a, n, m, b) => (!a.shape ? girth(a) * 0.7 : m.end?.kind === 'actor' && m.end.value === b ? a.shape.nose : a.shape.bodyR);
/** Yönü söylenmemiş devrilme: gövde dönükken yan taraf kameraya bakabilir. Oyuncu kameranın üstüne değil, sahnenin yanına ya da arkasına devrilir. */
function planFalls(C) {
  for (const n of C.names) for (const x of C.actors[n].acts) if (x.auto) {
    x.arg = x.side ??= x.arg;
    const a = C.actors[n], y = facing(C, a, n, locate(a, x.t0 + 0.1), x.t0 + 0.1, null).yaw, z = { left: Math.sin(y), right: -Math.sin(y), back: -Math.cos(y) };
    if (z[x.arg] > 0.5) x.arg = Object.keys(z).sort((p, q) => z[p] - z[q])[0];
  }
}

/**
 * İnsanların oturakları ve uykuları. Oturan insan ayaklarını yerinde bırakır, kalçası arkasındaki oturağa iner; oturak sahne boyunca durur.
 * Yönü, oturduğu sürede baktığı yönlerin ortalamasıdır: gövde sandalyeyle kalır, baş döner. Yürüyüş yolları yeniden çıkarılınca bu da yenilenir.
 */
function planSeats(C) {
  const set = typeof C.set === 'string' ? { preset: C.set } : C.set ?? {}, indoor = !C.world && (set.preset ?? 'studio') === 'studio';
  C.seats = [];
  for (const n of C.names) {
    const a = C.actors[n]; a.seats = []; a.naps = [];
    if (a.spec.kind !== 'person') continue;
    const Q = (a.seatDims ??= personSeat(a.spec)), next = (t) => a.sits.find(([s, v]) => v === 0 && s > t)?.[0] ?? C.end, walk = (t) => a.moves.find((m) => m.t0 >= t)?.t0 ?? C.end;
    for (const ev of a.sits) if (ev[1]) {
      const [t0, , on] = ev, own = a.bound?.get(ev);
      if (on === 'ground') continue;
      if (own) { a.seats.push({ t0, yaw: own.yaw, kind: own.kind, who: n, h: own.h, w: Q.w, x: own.x, z: own.z, feet: own.feet, table: own.table }); continue; } // mekânın kendi oturağı
      const t1 = Math.min(next(t0), walk(t0)), L = locate(a, t0 + 0.01); let sx = 0, sz = 0;
      for (let k = 0; k < 9; k++) { const y = facing(C, a, n, L, lerp(Math.min(t0 + 0.5, t1), t1 - 0.01, k / 8), null).yaw; sx += Math.sin(y); sz += Math.cos(y); }
      const yaw = Math.atan2(sx, sz), prop = on && C.actors[on]?.isProp ? C.actors[on] : null, kind = prop ? null : on ?? C.looseSeat ?? (indoor ? (Q.old ? 'chair' : 'stool') : 'log');
      const E = { t0, yaw, kind, who: n, h: Q.h, w: Q.w, x: L.x - Math.sin(yaw) * Q.back, z: L.z - Math.cos(yaw) * Q.back, feet: [L.x, L.z] };
      if (prop) { const q = locate(prop, t0); E.x = q.x; E.z = q.z; E.h = 0.57 * (prop.spec.scale ?? 1); }
      a.seats.push(E);
      if (kind && !C.seats.some((s) => s.kind === kind && Math.hypot(s.x - E.x, s.z - E.z) < 0.2)) C.seats.push(E);
    }
    for (const x of a.acts) if (x.type === 'sleep') { const b = a.naps.at(-1); if (b && x.t0 - b.t1 < 0.7) b.t1 = x.t1; else a.naps.push({ t0: x.t0 + (x.edge ? 0.7 : 0), t1: x.t1, in: x.t0 > C.start + 0.05, out: true, edge: x.edge }); }
    for (const b of a.naps) if (b.edge && b.t1 < C.end - 0.05) b.t1 -= 0.95; // yatağın kenarına oturur, oradan yatar; kalkarken de öyle
    for (const b of a.naps) if (b.t1 >= C.end - 0.05) b.out = false; // sahne uykuda biterse kalkmaz
    for (const b of a.naps) b.yaw = facing(C, a, n, locate(a, b.t0), b.t0, null).yaw; // uyurken dönmez
    bindBeds(C, a, (t) => { const s = resting(a, t), L = locate(a, t); return s.seat && s.sit > 0.5 ? s.seat : L; }); // yakında yatak varsa oraya yatar
    for (const x of a.acts) if (x.at && x.type !== 'eat') { // oturan: `put` önündeki masaya bırakır; kolunun yetmediği yer söylenir
      const R = resting(a, x.tc), s = R.seat, H = Q.H; if (!s || R.sit < 0.5) continue;
      if (x.auto && x.type === 'put') { x.at[0] = s.x + Math.sin(s.yaw) * 0.40 * H + Math.cos(s.yaw) * -0.10 * H; x.at[1] = s.z + Math.cos(s.yaw) * 0.40 * H - Math.sin(s.yaw) * -0.10 * H; }
      else { const d = Math.hypot(x.at[0] - s.x, x.at[1] - s.z), w = `Screenplay${C.label}: ${n} is sitting at ${x.t0.toFixed(1)} s and cannot reach "${x.prop}", ${(d - 0.62 * H).toFixed(1)} units too far. Let them stand first, or move the prop nearer`; if (d > 0.62 * H && !C.warnings.includes(w)) C.warnings.push(w); }
    }
  }
}
/** Oturanın önündeki masa: { y: yükseklik, z: kenarının oturma noktasından uzaklığı } ya da null. Oturağa bir kez yazılır (mekân değişmez). */
function deskOf(C, s, H) {
  if (s.desk !== undefined || !C.restAt || !s.table) return s.desk ?? null;
  for (let d = 0.10; d < 0.46; d += 0.01) { const y = C.restAt(s.x + Math.sin(s.yaw) * d * H, s.z + Math.cos(s.yaw) * d * H); if (y > 0.22 * H && y < 0.66 * H) return (s.desk = { y, z: d * H }); }
  return (s.desk = null);
}
/**
 * Oturanın oturağa göre dönmek istediği açı (radyan), sarılmadan: konuştuğu kişi sandalyenin arkasına geçince baş ve omuz aynı yanda kalır. Hedef iyice öteki yana
 * (π + 0,9'un ötesine) geçince yumuşakça o yana döner. Saf.
 */
function seatedTurn(C, a, n, chair, yaw) {
  const y0 = (chair.turn ??= { k: Math.round((facing(C, a, n, locate(a, chair.t0), chair.t0, null).yaw - chair.yaw) / (2 * Math.PI)) }).k, d = yaw - chair.yaw - y0 * 2 * Math.PI, w = wrap(d), v = Math.abs(d) % (2 * Math.PI), s = Math.sign(d) || 1;
  if (v <= Math.PI || Math.abs(d) > 2 * Math.PI) return w;
  return s * lerp(1.35, Math.max(-1.35, v - 2 * Math.PI), smoothstep(Math.PI, Math.PI + 1.7, v)); // baş en çok 1,05 döner: ara değer o sınırın hemen dışından ölçülür, yoksa geçişin tamamı birkaç karede olurdu
}
/** Oturma (0–1), oturduğu yer ve yatma (0–1). Saf. */
function resting(a, t) {
  let sit = 0, seat = null, lie = 0, yaw = 0, bed = null, edge = false, down = 0, lean = 0; const man = a.spec.kind === 'person', toon = isToon(a), beast = a.leg?.quad && a.spec.style === 'real' /* gerçek hayvan ağırdır: 0,45 sn'de oturmaz */;
  for (const [st, v] of a.sits) if (t >= st) { const x = clamp((t - st) / (man ? (a.seats?.length ? 1.0 : 0.7) : beast ? (v ? 0.85 : 0.68) : a.seats?.length ? 0.7 : toon ? 0.62 : 0.45)), up = (man || toon) && v < sit, k = beast ? smoothstep(0, 1, x) : io(up ? clamp((x - 0.16) / 0.84) : x); lean = x < 1 && Math.abs(v - sit) > 0.01 ? (up ? smoothstep(0, 0.36, x) * (1 - smoothstep(0.52, 0.95, x)) : smoothstep(0.06, 0.44, x) * (1 - smoothstep(0.58, 0.98, x))) : 0; /* kalkan önce öne eğilir, ağırlığı ayaklarına alır, sonra yükselir; oturan eğilerek iner, yerleşince doğrulur */ down = k < 1 && v > sit ? 1 : 0; /* oturuyor (kalkmıyor): gövde daha çok eğilir */ sit = lerp(sit, v, k); } // insan acele etmeden oturur ve kalkar: öne eğilir, elleri dizinde
  if (a.seats?.length) for (const s of a.seats) if (t >= s.t0) seat = s;
  if (seat && a.sits.some(([st, v, on]) => v && on === 'ground' && st > seat.t0 && t >= st)) seat = null;
  for (const b of a.naps ?? []) if (t > b.t0 && t < b.t1) { yaw = b.yaw ?? 0; bed = b.bed ?? null; edge = !!b.edge; const r = Math.min(1.1, (b.t1 - b.t0) * 0.35); lie = Math.min(b.in ? io((t - b.t0) / r) : 1, b.out ? io((b.t1 - t) / r) : 1); }
  edge &&= !!seat && sit > 0; if (bed && !edge) sit *= 1 - lie;
  return { sit, seat, lie, yaw, bed, edge, down, lean, flat: edge ? lie : lie * (1 - sit) }; // edge: yatağın kenarında oturuyorken yatar (kalça yüksekliği korunur, ayağa kalkmaz)
}
/** Oyuncunun gövdesinin yeri ve başının ayaktakine göre ne kadar alçaldığı (oturan ve yatan insan). Diğerlerinde locate ile aynıdır. */
function spot(C, n, t, head = 1) {
  const a = C.actors[n], Q = a.seatDims; let L = locate(a, t);
  for (const d of C.keep ?? []) { const s = (L.x - d.x) * d.n[0] + (L.z - d.z) * d.n[1]; if (s < 0.55) { const u = ((L.x - d.x) * d.t[0] + (L.z - d.z) * d.t[1]) * (1 - clamp(-s / 0.5)); L = { ...L, x: d.x + d.t[0] * u + d.n[0] * 0.55, z: d.z + d.t[1] * u + d.n[1] * 0.55 }; } } // kapının ardındaki oyuncu: kadraj kapının önünde kalır, duvarın dışına çıkmaz
  { const D = head >= 1 && a.acts.length && C.doors?.length ? doorShift(C, a, t, L, 0.45) : null; if (D) L = { ...L, x: L.x + D[0], z: L.z + D[1] }; } // kapıyı iten eşiğe adım atar: tek kişilik kadraj izler (eşik duvarın hizasındadır, kamera odada kalır); grup çekimi yerinde durur
  if (a.spec.kind === 'person' && !a.sits.length) for (const x of a.acts) if (x.at && t > x.t0 && t < x.t1 && C.heights) { // yere çömelen: başı alçalır ve öne gider, kadraj izler
    const H = tall(C, n), r = ((C.restAt?.(...x.at) ?? 0) + (C.grips?.[x.prop] ?? 0.1)) / H; if (r > 0.42) break;
    const e = smoothstep(x.t0, lerp(x.t0, x.tc, 0.92), t) * (1 - smoothstep(x.tc + 0.04, lerp(x.tc, x.t1, 0.85), t)), d = Math.hypot(x.at[0] - L.x, x.at[1] - L.z) || 1, go = clamp(d - 0.10 * H, -0.3, 1.6) / d * e * head;
    return { ...L, x: L.x + (x.at[0] - L.x) * go, z: L.z + (x.at[1] - L.z) * go, low: head >= 1 ? (r < 0.21 ? 0.36 : 0.16) * H * e : 0 }; // grup çekimi çömelene yaklaşmaz: kadraj zaten onu alır, kamera pompalamaz
  }
  if (!Q || (!a.sits.length && !a.naps?.length)) return L;
  const { sit, seat, lie, yaw: y, bed, flat } = resting(a, t); if (sit <= 0 && lie <= 0) return L;
  let x = L.x, z = L.z, low = seat ? Q.low + Q.h - seat.h : Q.floor; if (seat) { x = lerp(x, seat.x, sit); z = lerp(z, seat.z, sit); }
  low = lerp(low * sit, Q.lie - (bed ? bed.h + Math.sin(bed.rise ?? 0) * Q.len * 0.42 : 0), flat); if (bed) { x = lerp(x, bed.x, flat); z = lerp(z, bed.z, flat); } if (flat > 0) { x -= Math.cos(y) * Q.len * 0.8 * flat * head; z += Math.sin(y) * Q.len * 0.8 * flat * head; }
  return { ...L, x, z, low };
}

const lastAngle = (a) => { let y = 0; for (const e of a.faces) if (e.kind === 'angle') y = e.value; return y; };

function faceEvent(v) {
  if (typeof v === 'number') return { kind: 'angle', value: v, body: 1 };
  if (Array.isArray(v)) return { kind: 'point', value: v, body: 0.85 };
  if (v === 'camera' || v == null) return { kind: 'angle', value: 0, body: 1 };
  // Oyuncu baktığı kişiye gövdesiyle döner (%85), kalanını baş tamamlar.
  return { kind: 'actor', value: v, body: 0.85 };
}

// ── Otomatik bakış ──
// Konuşan muhatabına, dinleyenler konuşana bakar; muhatap yoksa konuşan canlı kameraya bakar.
// Önce baş döner (sınırına kadar), açının kalanını gövde tamamlar. Açık `look`/`point`/`hug` her zaman önceliklidir.
export const GAZE = {
  head: 0.62,    // baş dönüş sınırı (radyan, ~35°); fazlasını gövde alır
  neck: 0.2,     // konuşmada baş payı: gövde muhataba döner, başa yalnız bu kadarı kalır
  aside: 0.42,   // kendisine söylenmeyen repliği dinleyenin baş payı: gövdesi daha az döner
  cheat: 0.1,    // sahne kuralı: oyuncular birbirine bakarken açının bu kadarını kameraya "çalar" (yüz büsbütün profile dönmez)
  in: 0.65,      // hedefe dönüş süresi (sn)
  out: 0.6,      // bırakınca eski duruşa dönüş süresi (sn)
  delay: 0.15,   // dinleyen, konuşma başladıktan bu kadar sonra döner
  hold: 0.35,    // replik bittikten sonra bakış bu kadar daha sürer
  bridge: 5,     // iki bakış arasındaki bundan kısa boşluk doldurulur: konuşma sürerken oyuncular dönüp durmaz
  link: 5,       // önceki/sonraki konuşmacı bu kadar saniye içindeyse muhatap odur
  reach: 7,      // muhatap bulunamazsa bu mesafedeki en yakın oyuncu muhataptır
};

/**
 * Bakışı baş ve gövdeye böler: hedef `limit` içindeyse yalnız baş döner, fazlası gövdeye geçer.
 * `body` (0–1) gövdenin ne kadar dönebileceğidir (yürürken 0: gövde yolu izler, yalnız baş döner).
 * Döner: { yaw: gövde açısı, head: gövdeye göre baş açısı (|head| ≤ limit) }.
 */
export function splitGaze(target, base, { limit = GAZE.head, body = 1 } = {}) {
  const rel = wrap(target - base);
  limit *= 1 - smoothstep(Math.PI - 0.9, Math.PI, Math.abs(rel)) * body; // hedef tam arkadayken gövde bütün açıyı alır: hedef bir yandan öteki yana geçerken yön atlamaz
  const yaw = base + Math.sign(rel) * Math.max(0, Math.abs(rel) - limit) * body;
  return { yaw, head: clamp(wrap(target - yaw), -limit, limit) };
}

const lookTarget = (v) => (v == null || v === 'camera' ? 'camera' : typeof v === 'string' ? v : null); // null: bir noktaya ya da açıya bakış
const visibleAt = (a, t) => { let v = 1; for (const [vt, x] of a.vis) if (t >= vt) v = x; return v > 0; };
const asleepAt = (a, t) => a.acts.some((x) => x.type === 'sleep' && t >= x.t0 && t < x.t1);

/**
 * Bir replik kime söyleniyor? Açık `to` → önceki konuşmacı → sonraki konuşmacı → en yakın oyuncu → kamera.
 * talks: [{ who, t0, t1, to }] zaman sırasında. Saf fonksiyon.
 */
export function pickAddressee(talks, i, A, { link = GAZE.link, reach = GAZE.reach } = {}) {
  const L = talks[i];
  if (L.to != null) return L.to;
  const ok = (n) => n !== L.who && A[n] && !A[n].isProp && visibleAt(A[n], L.t0);
  for (let j = i - 1; j >= 0; j--) { const P = talks[j]; if (L.t0 - P.t1 > link) break; if (ok(P.who)) return P.who; }
  for (let j = i + 1; j < talks.length; j++) { const N = talks[j]; if (N.t0 - L.t1 > link) break; if (ok(N.who)) return N.who; }
  const me = locate(A[L.who], L.t0);
  let best = null, bd = reach;
  for (const n of Object.keys(A)) {
    if (!ok(n)) continue;
    const p = locate(A[n], L.t0), d = Math.hypot(p.x - me.x, p.z - me.z);
    if (d < bd) { bd = d; best = n; }
  }
  return best ?? 'camera';
}

/** Repliklerden ve açık bakışlardan her oyuncu için bakış olayları üretir: a.gaze = [{ t, to }] (to: ad, 'camera' ya da null = bırak). */
function planGaze(A, names, talks, looks, steps, seen = []) {
  const segs = Object.fromEntries(names.map((n) => [n, []]));
  for (const r of seen) segs[r.who].push({ t0: r.t0, t1: r.t1, to: r.to, pri: r.pri, how: r.how, react: true });
  talks.sort((x, y) => x.t0 - y.t0);
  talks.forEach((L, i) => {
    const to = pickAddressee(talks, i, A);
    L.addressee = to;
    segs[L.who].push({ t0: L.t0, t1: L.t1 + GAZE.hold, to, pri: 2, how: L.face === false ? 'head' : L.face ? 'full' : 'talk' });
    for (const n of names) {
      const a = A[n];
      if (n === L.who || a.isProp || !visibleAt(a, L.t0) || asleepAt(a, L.t0)) continue;
      segs[n].push({ t0: L.t0 + GAZE.delay, t1: L.t1 + GAZE.hold, to: L.who, pri: 1, how: to === n ? 'talk' : 'aside' });
    }
  });
  // Açık bakış adımı boyunca geçerlidir (anlık bir adımdaysa bir sonraki adımın sonuna dek).
  // Kameraya bakış canlı kamerayı izler; başka hedefler otomatik bakışı o süre için kapatır.
  for (const lk of looks) {
    const st = steps[lk.step], next = steps[lk.step + 1];
    const end = Math.max(lk.t, st.t1 - st.t < 0.01 && next ? next.t1 : st.t1);
    if (end - lk.t < 1e-6 || !segs[lk.who]) continue;
    segs[lk.who].push({ t0: lk.t, t1: end, to: lk.to === 'camera' ? 'camera' : null, pri: 3 });
  }
  for (const n of names) {
    const S = segs[n], ev = [];
    if (!S.length) continue;
    // Zaman çizelgesini sınırlarda böl; her aralıkta önceliği en yüksek (eşitse en son başlayan) bakış geçerli.
    const cuts = [...new Set(S.flatMap((x) => [x.t0, x.t1]))].sort((x, y) => x - y);
    const runs = [];
    for (let k = 0; k < cuts.length - 1; k++) {
      const m = (cuts[k] + cuts[k + 1]) / 2;
      let win = null;
      for (const x of S) if (m >= x.t0 && m < x.t1 && (!win || x.pri > win.pri || (x.pri === win.pri && x.t0 >= win.t0))) win = x;
      const to = win ? win.to : undefined; // undefined: boşluk; null: açık bakışın kapattığı aralık
      const prev = runs.at(-1), how = win?.how;
      if (prev && prev.to === to && prev.how === how) prev.t1 = cuts[k + 1]; else runs.push({ t0: cuts[k], t1: cuts[k + 1], to, how, react: win?.react });
    }
    // Kısa boşlukları doldur: iki bakış arasında baş geri dönüp tekrar gelmesin.
    for (let k = 1; k < runs.length - 1; k++) {
      const r = runs[k];
      if (r.to === undefined && r.t1 - r.t0 < (runs[k - 1].react || runs[k + 1].react ? 0.8 /* tepki bakışı kısadır: aradaki boşlukta kişi kendi işine döner */ : GAZE.bridge) && runs[k - 1].to != null) { r.to = runs[k - 1].to; r.how = runs[k - 1].how; }
    }
    for (const r of runs) {
      const to = r.to ?? null, last = ev.at(-1);
      if ((last?.to ?? null) === to && (to === null || last.how === r.how)) continue;
      ev.push({ t: r.t0, to, how: r.how, ...(r.react && { react: true }) });
    }
    A[n].gaze = ev;
  }
}

// ── Yanındakilerin tepkisi ──
// Biri düşünce, bağırınca, sevinince ya da bir şey uzatınca yanındaki insanlar donup kalmaz: her biri kendi gecikmesiyle bakar, irkilir, kaşını kaldırır ya da gülümser.
// Yazılan her şey önceliklidir: kendi eylemi, repliği ya da o sırada yazılmış ruh hali olan tepki vermez; açık `look` bakışı alır. Gövde ve yüz: person-act.js → reactTo.
const SEES = { fall: 6.5, cheer: 5, give: 4.5, shout: 5 }, GLAD = new Set(['normal', 'happy', 'wow', 'curious', 'proud', 'shy']);
/** Bağırma: ünlemle biten ve büyük harfle, çift ünlemle ya da öfke ve korkuyla söylenen söz. */
const shouted = (L, mood) => !L.whisper && /!/.test(L.line.text) && (/\p{Lu}{3}/u.test(L.line.text) || /!!/.test(L.line.text) || mood === 'angry' || mood === 'scared');
/** a.react'a { type: 'startle' | 'glad' | 'notice', t0, t1, amp } yazar; döner: bakışlar [{ who, t0, t1, to, pri, how }] (planGaze). Saf: gecikme ve büyüklük kişinin tohumundan gelir. */
function planReactions(A, names, talks, end) {
  const ev = [], seen = [], last = {};
  for (const n of names) { const a = A[n]; if (a.isProp) continue; for (const x of a.acts) { const len = x.t1 - x.t0; if (x.type === 'fall') ev.push({ kind: 'fall', who: n, t: x.t0 + 0.07 * len, t1: x.t0 + 0.88 * len }); else if (x.type === 'cheer') ev.push({ kind: 'cheer', who: n, t: x.t0, t1: x.t1 + 0.2 }); else if (x.type === 'give' && x.with) ev.push({ kind: 'give', who: n, to: x.with, t: x.t0 + 0.1, t1: x.t1 + 0.2 }); } }
  for (const L of talks) if (L.line && shouted(L, moodAt(A[L.who], L.t0))) ev.push({ kind: 'shout', who: L.who, t: L.line.start, t1: L.line.start + 1.1 });
  ev.sort((p, q) => p.t - q.t || (p.kind === 'fall' ? -1 : 0));
  for (const e of ev) for (const n of names) {
    const a = A[n]; if (a.spec.kind !== 'person' || n === e.who || n === e.to || !visibleAt(a, e.t) || !visibleAt(A[e.who], e.t) || asleepAt(a, e.t)) continue;
    const P = locate(a, e.t), Q = locate(A[e.who], e.t), d = Math.hypot(P.x - Q.x, P.z - Q.z); if (d > SEES[e.kind]) continue;
    const old = a.spec.age === 'elder', h = hash2(a.self + 2.6, e.t * 1.7 + 0.3), t0 = e.t + (e.kind === 'shout' ? 0.10 + 0.14 * h : e.kind === 'fall' ? 0.14 + 0.26 * h : 0.22 + 0.45 * h) * (old ? 1.35 : 1);
    const mine = (x0, x1) => x0 < e.t1 && x1 > t0 - 0.25;
    const busy = a.acts.some((x) => x.t0 <= t0 + 0.5 && x.t1 > t0 - 0.15) || a.lines.some((l) => l.start - 0.3 < t0 + 0.6 && l.end > t0) || (a.holds ?? []).some(([s]) => Math.abs(s - t0) < 0.4); if (busy) continue;
    const t1 = Math.min(e.t1 + 0.35 * h, end, ...[...a.acts.map((x) => x.t0), ...a.lines.map((l) => l.start)].filter((s) => s > t0).map((s) => s - 0.1)); if (t1 - t0 < 0.5 || (last[n] > t0 && e.kind !== 'fall')) continue;
    const go = a.moves.some((m) => mine(m.t0 - 0.2, m.t1)), down = a.sits.findLast?.(([s]) => s <= t0)?.[1], told = a.moods.some(([mt], i) => i > 0 && mt > e.t - 0.6 && mt < t1), mood = moodAt(a, t0), amp = (1 - 0.45 * (d / SEES[e.kind])) * (0.8 + 0.4 * hash2(a.self + 5.1, 1.7)) * (old ? 0.8 : a.spec.age === 'child' || a.spec.age === 'toddler' ? 1.15 : 1);
    last[n] = t1; if (e.kind !== 'shout') seen.push({ who: n, t0, t1, to: e.kind === 'give' && h > 0.5 ? e.to : e.who, pri: e.kind === 'fall' ? 1.5 : 0.6, how: go || down ? 'head' : 'aside' }); // bağıranı zaten dinler
    if (told) continue; // o anda yazılmış ruh hali kalır
    const type = e.kind === 'fall' || e.kind === 'shout' ? 'startle' : e.kind === 'cheer' && GLAD.has(mood) ? 'glad' : 'notice';
    a.react.push({ type, t0, t1, amp: amp * (e.kind === 'shout' ? 0.55 : 1), care: e.kind === 'fall', still: !go && !down });
  }
  return seen;
}

// ── Oyunculuk planı ──
// Replikten jestler (soru: baş eğilir, kaşlar kalkar; ünlem: daha büyük poz; "hayır"/"evet": baş sallanır; "sen", "şu": muhatap
// gösterilir), dinleyenlerin tepkileri (baş sallama, kaş kaldırma) ve göz kırpma anları. Hepsi derlemede, düz veri olarak üretilir;
// poz fonksiyonu yalnızca okur.
const ARM_GEST = new Set(['ask', 'bang', 'you', 'me', 'big', 'hi', 'hmm', 'whisper']);
function planActing(A, names, talks, t0, t1) {
  talks.forEach((L, ti) => {
    const a = A[L.who], line = L.line, len = line.end - line.start, at = (x) => line.start + x * len;
    const busy = (x0, x1) => a.acts.some((x) => x.t0 < x1 && x.t1 > x0);
    let armEnd = -1, beatAt = -1;
    // Kol isteyen jestler üst üste binmez; aynı anda açık bir eylem varsa (el sallama, alkış…) kollar ona kalır.
    const add = (g) => { if (ARM_GEST.has(g.type)) { if (g.t0 < armEnd - 0.05 || busy(g.t0, g.t1)) g.arms = false; else armEnd = g.t1; } a.gest.push(g); };
    const side = hash2(a.seed, ti * 1.3) > 0.5 ? 1 : -1, stops = [];
    if (L.whisper) add({ type: 'whisper', t0: line.start - 0.15, t1: line.end + 0.2 });
    for (const c of lineCues(line.text)) {
      const tc = at(c.x), wl = c.len * len;
      if (c.type === 'stop') stops.push(tc);
      else if (c.type === 'ask') { add({ type: 'ask', t0: Math.max(line.start - 0.05, tc - 0.6), t1: tc + 0.55, side }); stops.push(tc); }
      else if (c.type === 'bang') { add({ type: 'bang', t0: Math.max(line.start - 0.05, tc - 0.75), t1: tc + 0.4 }); stops.push(tc); }
      else if (c.type === 'beat') { if (tc - beatAt > 0.34) { a.gest.push({ type: 'beat', t0: tc - 0.05, t1: tc + 0.32, side: hash2(a.seed + 3, tc) > 0.5 ? 1 : -1 }); beatAt = tc; } }
      else add({ type: c.type, t0: tc - 0.1, t1: tc + Math.max(0.55, wl + 0.42), side });
    }
    if (stops.at(-1) < line.end - 0.25 || !stops.length) stops.push(line.end);
    for (const tc of stops) a.cues.push(tc + 0.08); // cümle sonunda göz kırpılır
    // Dinleyenler: muhatap daha çok, ötekiler daha az tepki verir. Duraklarda baş sallar, soruda başını eğer, ünlemde irkilir.
    for (const n of names) {
      const b = A[n];
      if (n === L.who || b.isProp || !visibleAt(b, L.t0) || asleepAt(b, L.t0)) continue;
      const mine = L.addressee === n, bs = hash2(b.seed, ti * 2.1) > 0.5 ? 1 : -1;
      b.react.push({ type: 'listen', t0: L.t0 + GAZE.delay, t1: line.end + 0.25, amp: mine ? 1 : 0.5, side: bs, who: L.who });
      stops.forEach((tc, k) => {
        if (hash2(b.seed + ti, k * 1.7) < (mine ? 0.8 : 0.35)) b.react.push({ type: 'nod', t0: tc + 0.08, t1: tc + 0.78, amp: 0.6 + 0.4 * hash2(b.seed, tc) });
        b.cues.push(tc + 0.32);
      });
      for (const g of a.gest) {
        if (g.t0 < line.start - 0.2 || g.t0 > line.end) continue;
        if (g.type === 'ask' && mine) b.react.push({ type: 'tilt', t0: g.t1 - 0.5, t1: g.t1 + 0.7, side: bs });
        if (g.type === 'bang') b.react.push({ type: 'perk', t0: g.t0 + 0.12, t1: g.t1 + 0.45, amp: mine ? 1 : 0.6 });
      }
    }
  });
  // Göz kırpma: bakış değişimlerine, cümle sonlarına ve ruh hali değişimlerine bağlanır; uzun boşlukları tohumlu aralıklar doldurur.
  for (const n of names) {
    const a = A[n];
    if (a.isProp) continue;
    const cues = [...a.cues, ...(a.gaze ?? []).map((e) => e.t + 0.12), ...a.faces.filter((e) => e.t > t0).map((e) => e.t + 0.12), ...glances(a.self, t0, t1).map((t) => t + 0.02)];
    for (const c of a.cuts ?? []) if (c > t0 && moodAt(a, c + 1e-4) !== 'wow' && moodAt(a, c + 1e-4) !== moodAt(a, c - 1e-4)) cues.push(c + 0.02); // şaşkınlıkta gözler açık kalır
    a.blinks = planBlinks(cues, a.self, t0, t1);
  }
}

const _p2 = [0, 0];
/** Oyuncunun zemindeki konumu ve yürüyüş durumu. */
function locate(a, t) {
  let x = a.start[0], z = a.start[1], phase = 0, amount = 0, run = false, move = null, along = 0, from = 0;
  for (const m of a.moves) {
    if (t < m.t0) break;
    const len = m.t1 - m.t0, u = clamp((t - m.t0) / len), v = m.legacy ? clamp((u - m.hold) / (1 - m.hold)) : u;
    const e = m.legacy ? v * v * (3 - 2 * v) * 0.5 + v * 0.5 : travel(u, m.ramp, m.hold); // yavaş başlar, yavaş durur (bkz. motion.js)
    if (e >= 1 || !m.path) { x = lerp(m.from[0], m.to[0], e); z = lerp(m.from[1], m.to[1], e); } else { pathAt(m.path, e, _p2); x = _p2[0]; z = _p2[1]; }
    from = phase; phase += stridePhase(e, m);
    if (u < 1) {
      amount = m.legacy ? smoothstep(0, 0.12, v) * (1 - smoothstep(0.9, 1, v)) : smoothstep(m.hold * len * (m.pivot > 0 && (hasFeet(a) || a.leg?.quad) ? 1 : 0.6) /* iki ayaklı, yerinde dönüşünü bitirmeden yürüyüşe geçmez: dönüş adımları yarıda kalıp ayaklar yerde savruluyordu */, m.hold * len + m.in, t - m.t0) * (1 - smoothstep(len - m.out, len, t - m.t0));
      run = !!m.run; move = m; along = e;
    }
  }
  return { x, z, phase, amount, run, move, along, from };
}

/** Oyuncunun t anındaki ruh hali: `mood` olayları, üstüne o an süren eylemin verdiği yüz. Saf. */
function moodAt(a, t) {
  let m = a.moods[0][1];
  for (const [mt, v] of a.moods) if (t >= mt) m = v;
  for (const x of a.acts) {
    if (t < x.t0 || t >= x.t1) continue;
    if (x.type === 'fall') { const u = (t - x.t0) / (x.t1 - x.t0); m = u < 0.3 ? 'wow' : u < 0.8 ? 'sad' : m; }
    else if (ACT_MOOD[x.type]) m = ACT_MOOD[x.type];
  }
  return m;
}
/** t anından önceki son gerçek ruh hali değişimi: { tc, before } ya da null. Saf. */
function lastMoodCut(a, t) {
  for (let i = (a.cuts?.length ?? 0) - 1; i >= 0; i--) {
    const tc = a.cuts[i];
    if (tc > t) continue;
    const before = moodAt(a, tc - 1e-4);
    if (before !== moodAt(a, tc + 1e-4)) return { tc, before };
  }
  return null;
}
// Kaşlar: [kalkıklık, eğim (+ üzgün: iç uçlar yukarı, − kızgın: iç uçlar aşağı)] ve gözbebeği büyüklüğü, ruh haline göre.
const BROW = { normal: [0, 0], happy: [0.3, 0], sad: [0.15, 1], angry: [-0.45, -1], wow: [1, 0], scared: [0.75, 0.85], sleepy: [-0.1, 0.3], shy: [0.25, 0.5], proud: [0.4, -0.12], disgusted: [-0.4, -0.65], curious: [0.75, 0.12] };
/** Göz bebeğinin ışığa göre tabanı: gece ve loş odada büyük, parlak gündüz dışarıda küçük (ruh hâli bunun üstüne biner). */
const pupilLight = (set) => { const pr = typeof set === 'string' ? set : set?.preset, tm = typeof set === 'object' ? set?.time : null, out = ['meadow', 'beach', 'world', 'lake', 'street', 'forest'].includes(pr); return pr === 'night' || tm === 'night' ? 1.14 : tm === 'evening' || tm === 'dusk' ? 1.08 : tm === 'dawn' ? 1.04 : out && pr !== 'forest' ? 0.92 : 1; };
const PUPIL = { normal: 1, happy: 1.04, sad: 0.97, angry: 0.9, wow: 1.14, scared: 0.84, sleepy: 0.95, shy: 1.05, proud: 1, disgusted: 0.92, curious: 1.1 };
const BROW_LEAD = 0.1; // kaşlar ifadeden bu kadar önce davranır (30 kare/sn'de 3 kare)
function browAt(a, t) {
  const tt = t + BROW_LEAD, to = BROW[moodAt(a, tt)] ?? BROW.normal, cut = lastMoodCut(a, tt);
  if (!cut || tt - cut.tc >= 0.22) return [to[0], to[1]];
  const from = BROW[cut.before] ?? BROW.normal, k0 = smoothstep(0, 1, (tt - cut.tc) / 0.22), k = k0 + 0.3 * Math.sin(Math.PI * k0) * (1 - k0); // hedefi biraz aşar, yerine oturur
  return [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
}

/** Bakış hedefinin dünya açısı ve baş eğimi. Kamera yoksa (kadraj hesapları, sınamalar) kamera +z yönündedir. */
const groundAt = (C, x, z) => (C.ground ? C.ground(x, z) : 0); // dünyada zemin yüksekliği (yerel); düz sette 0
const eyeOf = (C, n) => (C.actors[n].spec.kind === 'person' ? 0.92 : 0.72); // göz yüksekliği, boyun oranı
function gazeAim(C, n, L, to, t, cam, how) {
  const h0 = C.heights?.[n];
  if (typeof to === 'number') return [to, 0];
  if (to === 'camera') {
    if (!cam) return [0, 0];
    const eye = (h0 ?? 1.8) * eyeOf(C, n) + groundAt(C, L.x, L.z), horiz = Math.hypot(cam.x - L.x, cam.z - L.z);
    return [Math.atan2(cam.x - L.x, cam.z - L.z), clamp(-Math.atan2(cam.y - eye, horiz) * 0.55, -0.3, 0.3)];
  }
  const o = C.actors[to];
  if (!o) return [0, 0];
  const p = spot(C, to, t), dx = p.x - L.x, dz = p.z - L.z, h1 = C.heights?.[to], dip = (p.low ?? 0) - (spot(C, n, t).low ?? 0); // oturanın gözü alçaktadır
  const B = isBeast(C.actors[n].spec), far = Math.hypot(dx, dz) || 1, near = B ? Math.max(0.35, far - 0.7 * ((C.actors[n].shape?.nose ?? 0) + (o.shape?.nose ?? 0))) : far; // dört ayaklının başı gövdesinin önündedir: burun buruna duranların gözleri arası kök aralığından çok daha kısadır
  const pitch = h0 && h1 ? clamp(-Math.atan2(h1 * eyeOf(C, to) - h0 * eyeOf(C, n) - dip + groundAt(C, p.x, p.z) - groundAt(C, L.x, L.z), near) * 0.6, -0.25, B ? 0.42 : 0.25) : 0;
  return [openTo(Math.atan2(dx, dz), how === 'full' ? 1 : 1 - GAZE.cheat), pitch];
}

/** Yürüyüşün gövde yönündeki ağırlığı (0: duruş, 1: yol). Ayaklar yola çıkmadan 1 olur, durduktan sonra söner; art arda yürüyüşlerde arada sönmez. */
function walkWeight(a, i, t) {
  const m = a.moves[i], next = a.moves[i + 1], t0 = m.t0 - m.pre;
  if (t <= t0 || !m.path || m.path.len < 1e-3) return 0;
  if (t < m.te) return smoothstep(t0, m.te, t);
  if (next?.chain) return t < next.te ? 1 : 0; const back = Math.min(m.back ?? TURN_BACK, m.by != null ? Math.max(0.3, m.by - m.t1) : Infinity) /* varınca yiyeceğe eğilen hayvan, başı inmeden oraya dönmüş olur (mouthBy) */;
  return t < m.t1 ? 1 : 1 - smoothstep(m.t1 - 0.02, m.t1 + back, t);
}
/**
 * Oyuncunun t anındaki yönü: gövde açısı, gövdeye göre baş açısı ve baş eğimi. Saf.
 * Dururken yönü olaylar ve bakış belirler (standing); yürürken gövde yolun o andaki yönündedir, yalnız baş bakışı izler.
 */
function facing(C, a, n, L, t, cam) {
  const S = standing(C, a, n, L, t, cam);
  for (let i = 0; i < a.moves.length; i++) {
    const m = a.moves[i];
    if (t <= m.t0 - m.pre) break;
    const k = walkWeight(a, i, t);
    if (k <= 0) continue;
    const u = clamp((t - m.t0) / (m.t1 - m.t0)), v = m.legacy ? clamp((u - m.hold) / (1 - m.hold)) : 0, dir = pathHeading(m.path, m.legacy ? v * v * (3 - 2 * v) * 0.5 + v * 0.5 : travel(u, m.ramp, m.hold));
    const ref = t > m.t1 || (m.end && t >= m.end.t) /* varış duruşu yolun son yönünden başlar: fark artık oraya göredir */ ? m.relEnd ?? 0 : m.rel ?? 0, rel = ref + wrap(dir - S.yaw - ref); // dönüşün tarafı planda seçilir (planWalks): gövde yarı yolda taraf değiştirmez
    const yaw = S.yaw + rel * k * (1 - (m.keep ?? 0)), off = wrap(S.aim - yaw);
    S.head += (S.gw * clamp(off, -GAZE.head, GAZE.head) * (1 - smoothstep(2, 2.8, Math.abs(off))) - S.head) * k;
    S.yaw = yaw;
  }
  return S;
}
/** Açının bir payını kameraya çalar (k < 1); hedef arkaya geçtikçe pay kalkar, tam arkadan geçerken yön atlamaz. */
const openTo = (y, k) => y * (k + (1 - k) * smoothstep(2, Math.PI, Math.abs(y)));
function standing(C, a, n, L, t, cam, probe = null) {
  // Yön: yönelim olayları (faces) ve otomatik bakış (gaze) tek zaman sırasında katlanır. Her olay yeni bir duruş hedefi verir (gövde, baş, eğim) ve oyuncu
  // ona yumuşakça geçer. Hedefler birbirine göre açılır (tgt): dönüşün tarafı olay başladığı anda belli olur (C.turnSides; probe: o anı hesaplayan çağrı), hedef oyuncunun arkasından geçerken gövde tek karede öteki yana atlamaz.
  let yaw = 0, head = 0, pitch = 0, tgt = 0, gw = 0, gYaw = 0, pair = 0, bt = 0, bh = 0, g = null; // pair: birine (kameraya değil) dönük olma ağırlığı
  const F = a.faces, G = a.gaze ?? [];
  let face = null;
  for (let i = 0, j = 0; ;) {
    const f = F[i], q = G[j], isFace = !!f && (!q || f.t <= q.t), e = isFace ? f : q;
    if (!e || t < e.t) break;
    if (isFace) i++; else j++;
    if (e.walk) continue; // yürüyüşün yönü yoldan gelir
    if (isFace) face = e; else g = e.to == null ? null : e;
    if (isFace) {
      let target = face.value;
      if (face.kind !== 'angle') { const p = face.kind === 'actor' ? locate(C.actors[face.value], t) : { x: face.value[0], z: face.value[1] }; target = Math.atan2(p.x - L.x, p.z - L.z); }
      bt = openTo(target, face.body); bh = face.body < 1 ? clamp(wrap(target - bt), -0.45, 0.45) : 0;
    }
    let k = isFace ? io((t - e.t) / 0.4) : smoothstep(0, 1, (t - e.t) / (g ? GAZE.in : GAZE.out)); // bakış io'dan yumuşak: tepe hızı daha düşük, baş savrulmaz
    let y = bt, h = bh, pt = !g && face?.kind === 'actor' && isBeast(a.spec) ? gazeAim(C, n, L, face.value, t, cam)[1] : 0; // birine dönük duran hayvan onun yüzüne bakar: bakış olayı olmayınca ("then") iri köpek küçüğün başının üstünden ileriye bakıyordu
    if (g) {
      const [ty, tp] = gazeAim(C, n, L, g.to, t, cam, g.how), s = splitGaze(ty, bt, { limit: g.to === 'camera' || g.how === 'head' ? GAZE.head : g.how === 'aside' ? GAZE.aside : g.how === 'full' ? 0.02 : GAZE.neck, body: g.how === 'head' ? 0 : 1 });
      y = s.yaw; h = s.head; pt = tp; gYaw = gw < 1e-4 ? ty : gYaw + wrap(ty - gYaw) * k;
    }
    let r = 0;
    if (e === probe) return wrap(y - tgt);
    if (Math.abs(wrap(y - tgt)) > 1.5) { const S = (C.turnSides ??= new WeakMap()); r = S.get(e); if (r == null) S.set(e, (r = standing(C, a, n, locate(a, e.t), e.t, null, e))); }
    { const d = r + wrap(y - tgt - r); if (isFace && a.leg?.quad && a.spec.style === 'real' && Math.abs(d) > 0.6) k = io((t - e.t) / Math.min(quadTurn(a, d), e.by != null ? Math.max(0.4, e.by - e.t) : Infinity /* ağzıyla bir şeye uzanacak hayvanın gövdesi, başı inmeden oraya dönmüş olur (mouthBy) */)); /* baş önden gider */ else if (isFace && Math.abs(d) > 1 && isToon(a)) k = smoothstep(0, 1, (t - e.t) / (0.4 + 0.18 * (Math.abs(d) - 1))) /* çizgi karakter de arkasına tek sıçrayışta dönmez: 180° ~0,8 sn, iki üç adım */; else if (isFace && a.spec.kind === 'person' && Math.abs(d) > (a.spec.age === 'elder' ? 0.5 : 1.0)) k = smoothstep(0, 1, (t - e.t) / Math.max(0.4, (a.spec.age === 'elder' ? 0.98 /* yaşlı geniş dönüşü 6-7 küçük adıma böler */ : a.spec.age === 'child' || a.spec.age === 'toddler' ? 0.42 : 0.5) * Math.abs(d) / (Math.PI / 2))); /* insan yerinde bir fiskeyle dönmez: 90° yaklaşık yarım saniye (yaşlı ağır, çocuk çevik), ayaklar adımlayarak döner */ tgt += d; if (isFace) { const m = a.moves.find((m) => m.end === e); if (m?.path && m.path.len > 1e-3 && !m.keep) { const r0 = m.relEnd ?? 0; yaw = tgt + r0 + wrap(pathHeading(m.path, 1) - tgt - r0); } } /* yürüyüşün sonundaki dönüş, yürüyüşün bittiği yönden başlar (yürüyüşten önceki duruş yönünden değil): gövde önce geriye sapıp sonra dönmez */ } yaw += (tgt - yaw) * k; head += (h - head) * k; pitch += (pt - pitch) * k;
    if (!isFace) { gw += ((g ? 1 : 0) - gw) * k; pair += ((g && g.to !== 'camera' ? 1 : 0) - pair) * k; }
  }
  return { yaw, head, pitch, pair, aim: gYaw, gw };
}

// Üst üste binen hareket: gözler baştan önce (EYE_LEAD), baş gövdeden önce (BODY_LAG) döner. Saf fonksiyon ileriye ve geriye
// bakabildiği için gecikme, yönün başka bir andaki değerini okumaktan ibarettir.
const EYE_LEAD = 0.11, BODY_LAG = 0.09;
const ARM_UP = new Set(['wave', 'cheer', 'stretch', 'clap', 'point', 'facepalm', 'think', 'shrug', 'surprise']); // kolun büyük yol aldığı hareketler: insanda kalkış ve iniş daha uzun sürer
const NEAR_ARM = new Set(['facepalm', 'think', 'point', 'wave', 'yawn']), TO_FACE = new Set(['facepalm', 'think', 'yawn']), ARMS = new WeakMap();
/**
 * Tek kollu hareketi hangi kol yapar: 'L' ya da 'R'. Oyuncu çekimde yandan görünüyorsa kameraya yakın kol (uzaktaki, başın ve gövdenin
 * arkasında kalır); aşağı yukarı önden görünüyorsa hareketin alışılmış kolu. Çekim boyunca değişmez. Saf (sonuç önbelleğe alınır).
 */
function nearArm(C, n, act, shot, usual) {
  let per = ARMS.get(shot); if (!per) ARMS.set(shot, (per = {}));
  return (per[`${n}|${act.t0}|${act.type}`] ??= (() => {
    const a = C.actors[n], t = clamp((act.t0 + act.t1) / 2, shot.t, shot.t1), cam = new THREE.PerspectiveCamera(), L = locate(a, t);
    aimCamera(cam, shot, C, C.heights ?? {}, t, C.aspect ?? 16 / 9);
    const e = cam.userData.eye, F = facing(C, a, n, L, t, e), yaw = F.yaw * (act.type === 'wave' ? 1 - 0.6 * (1 - F.pair) : 1); // el sallarken kameraya döner
    const side = Math.sin(Math.atan2(e.x - L.x, e.z - L.z) - yaw);
    return Math.abs(side) < 0.25 ? usual : side > 0 ? 'L' : 'R'; // sol kol gövdenin +x yanındadır
  })());
}
// Anahtar kareler arası yumuşak geçiş: K = [[u, değer], …] (u artan). Uçların dışında ilk ve son değer geçerlidir.
const keys = (u, K) => { if (u <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (u < K[i][0]) return lerp(K[i - 1][1], K[i][1], smoothstep(K[i - 1][0], K[i][0], u)); return K.at(-1)[1]; };
/* self: kişinin kendine özgü jestlerinin ve bakışının tohumu. Yalnız kadrodaki sıradan gelseydi her filmin ilk kişisi aynı repliği aynı elle, aynı karede oynar, aynı anda göz kırpardı */
const selfOf = (n, c) => { let h = 2166136261; for (const ch of `${n}|${c.seed ?? ''}|${c.age ?? ''}|${c.sex ?? ''}|${c.build ?? ''}`) h = Math.imul(h ^ ch.codePointAt(0), 16777619); return ((h >>> 0) % 997) * 0.0731; };
/* own: dururken kendiliğinden yaptıklarının (ağırlık değiştirme, soluk, başın gezinmesi, dans kolları) tohumu. Kadrodaki yerden değil yalnız kim olduğundan gelir: her filmin ilk kişisi aynı anlarda ağırlık değiştirmez */
const ownBeat = (seed) => (((seed * 0.3637) % 1) + 1) % 1; // kadrodaki sıradan [0, 1): altın oranla dağılır, art arda gelenler birbirine yakın düşmez
/**
 * Ayakta duranın ağırlığı bir bacaktan ötekine geçer. Döner: −1 (sağ bacak) … 1 (sol). Süresi ve anları kişiye göre değişir (insan 4,3–6,6 sn, çizgi karakter 3,4–5,2), her zaman öteki bacağa geçmez (bazen aynı bacakta kalıp yerini düzeltir).
 * Hepsi aynı 3,9 sn'lik vuruşla ve tam sırayla değiştirirken yan yana duranlar birlikte sallanıyordu (ilinti ±0,5–0,8).
 */
const weightShift = (seed, t, toon) => {
  const T = (toon ? 0.79 : 1) * (4.3 + 2.3 * ownBeat(seed + 0.7)), q = t / T + 7 * hash2(seed, 2.9), k = Math.floor(q), v = (j) => ((j + (hash2(seed, 11 + Math.floor(j / 3) * 1.3) < 0.5 ? 1 : 0)) % 2 ? -1 : 1) * (0.62 + 0.38 * hash2(seed, j * 1.9 + 0.7)) /* ağırlık hep belirgin biçimde bir bacaktadır: ortada duran kişi asker gibi görünür, çizgi karakterin boştaki ayağı da yarı yolda havada kalıyordu */, d = 0.9 + 0.5 * hash2(seed + 2, k * 0.9);
  return lerp(v(k - 1), v(k), smoothstep(0, d, (q - k) * T - (T - 1.6) * hash2(seed + 1, k * 0.7)));
};
/**
 * İnişte dizlerin emdiği darbe (çömelme payı): yere değdiği andaki düşme hızını (v0, birim/sn) devralır, tb'de en derine iner, Td'de doğrulur. Kalça tek karede çökmez.
 */
const absorb = (tau, v0, min, tb, Td) => { if (tau <= 0 || tau >= Td) return 0; const c0 = v0 / 0.374 /* birim → çömelme payı (person-body.js: cr) */, d = clamp(c0 * tb / 2.9, min, 1.1), m = Math.min(c0 * tb, 2.9 * d), u = tau / tb; return u < 1 ? d * u * u * (3 - 2 * u) + m * u * (1 - u) * (1 - u) : d * (1 - smoothstep(tb, Td, tau)); };
// Eylem bittikten sonraki yaylanma (boyda): iniş, sıçrama ve irkilmenin ardından gövde bir kez fazla uzar, sonra yerine oturur.
/** Çizgi karakterin inişi: ezilir, dizleri kırılır, sonra doğrulur. Doğrulma eylem kısaysa eylemin bitiminden sonra da sürer; dört kareye sığdırılınca gövde fırlıyordu. */
/**
 * İnsanın sıçraması ve hoplaması. Eylemden önce başlar (çöker, kollar geriye gider) ve eylemden sonra biter (dizler inişi emer): pay yalnız eylemin içinden alınınca hoplama tek karede çöküyordu.
 * Kalça çömelmeden tam kopuş hızıyla çıkar (itiş süresi = 2 · derinlik / hız): dizler açılırken ve ayak yerden kesilirken sıçrama olmaz. Yükseklik insan ölçüsündedir (yetişkin ~%38 boy).
 */
const LEAP = { adult: 1, teen: 1, child: 0.8, toddler: 0.35, elder: 0.4 };
function leap(p, a, act, t, k, start) {
  const hop = act.type === 'hop', len = act.t1 - act.t0, a0 = hop ? 0.1 : 0.2, T0 = act.t0 + a0 * len, T1 = act.t0 + 0.84 * len, D = T1 - T0, h = (typeof act.arg === 'number' ? act.arg : act.arg?.height) ?? (hop ? 0.16 : 0.42) * (LEAP[a.spec.age] ?? 1), v0 = 4 * h / D;
  const R = hop ? 0.12 : 0.16, c0 = Math.min(0.2, 0.16 * v0 * R / 0.374) /* ayak, diz tam açılmadan kesilir: kalan açılma havada biter, diz tek karede kilitlenmez */, d = c0 + Math.min(0.85 - c0, v0 * R / 2 / 0.374), P = Math.max(R + 0.1, Math.min(hop ? 0.36 : 0.48, T0 - start)), q = t - (T0 - P); if (q <= 0 || t >= T1 + 0.55) return;
  const arm = hop ? 0.45 : 1, back = 0.7 * arm, fore = -1.9 * arm, x = (t - T0) / D; let c = 0, sw;
  if (t < T0) { const up = P - R; c = q < up ? d * smoothstep(0, up, q) : c0 + (d - c0) * (1 - ((q - up) / R) ** 2); }
  else if (t < T1) { c = c0 * (1 - smoothstep(-0.03, 0.13, t - T0)) / (1 - smoothstep(-0.03, 0.13, 0)); p.y += Math.max(0, h * 4 * x * (1 - x) - 0.374 * (c0 - c) * (1 - x)) * k; /* kalça balistik yükselir, ayak arkadan gelir */ p.tuck = Math.max(p.tuck ?? 0, (0.42 * bump(x) + 0.36 * smoothstep(0.6, 1.02, x)) * k); p.headPitch -= 0.10 * (1 - 2 * x) * k; }
  else { c = absorb(t - T1, v0 * 1.05, hop ? 0.16 : 0.3, 0.15, 0.5); p.tuck = Math.max(p.tuck ?? 0, 0.36 * (1 - smoothstep(0, 0.16, t - T1)) * k); } // dizler hafif kırık iner
  sw = keys(t, [[T0 - P, 0], [T0 - R * 1.1, back], [T0 + 0.42 * D, fore], [T0 + 0.56 * D, fore], [T1 + 0.3, 0]]); // kollar arkadan öne ve yukarı savrulur, inişten sonra iner
  p.crouch = Math.max(p.crouch ?? 0, c * k); p.lean += 0.38 * c * k; p.swingL += sw * k; p.swingR += sw * 0.94 * k; p.armL += 0.22 * Math.abs(sw) * k; p.armR += 0.22 * Math.abs(sw) * k;
  p.toes = Math.max(p.toes ?? 0, k * smoothstep(T0 - R * 0.7, T0 + 0.04, t) * (1 - smoothstep(T0 + 0.1, T0 + 0.6 * D, t)), 0.5 * k * smoothstep(T1 - 0.26, T1 - 0.04, t) * (1 - smoothstep(T1 - 0.02, T1 + 0.13, t))); // iterken topuk kalkar, ayak ucu en son kesilir; önce parmak kökü değer, topuk sonra iner
}
/**
 * İnsanın dansı: yerde, vuruşla. Ağırlık her vuruşta öteki ayağa geçer, boştaki ayak yana açılıp dokunur, dizler vuruşta kırılır, dirsekler bükük kollar karşı yana sallanır.
 * Kol biçimi her ölçüde (4 vuruş) değişebilir; hangisi olduğu kişiden gelir. b: vuruş sayısı, e: pay. Göğüs ve omuz person-move.js → joinBody'dedir.
 */
const DANCE_ARMS = [
  (c, d, s) => [-0.42 - 0.50 * s * c, 0.26, 1.35 + 0.25 * s * c], // yanda sallanan bükük kollar
  (c, d) => [-0.95 + 0.20 * d, 0.34, 1.55 + 0.25 * d], // yumruklar göğüs önünde, vuruşta iner
  (c, d, s) => [-0.30, 2.25 + 0.22 * s * c, 0.75 - 0.25 * s * c], // eller havada, iki yana salınır
  (c, d, s) => [-0.35 - 0.25 * s * c, 0.72 + 0.16 * d, 1.25], // dirsekler açık
];
function groove(p, a, b, e, holding) {
  const age = a.spec.age, toon = isToon(a), size = toon ? 1.15 : age === 'elder' ? 0.6 : age === 'toddler' ? 0.55 : 1, c = Math.cos(Math.PI * b), d = Math.cos(2 * Math.PI * b), lag = (x) => Math.cos(Math.PI * (b - x)), bar = b / 4 + hash2(a.own, 4.4), j = Math.floor(bar), kinds = age === 'elder' ? [0, 1, 3] : age === 'toddler' ? [1, 2] : [0, 1, 2, 3], pick = (i) => DANCE_ARMS[kinds[Math.floor(hash2(a.own + 0.6, i * 1.7) * kinds.length) % kinds.length]], x = smoothstep(0.82, 1, bar - j);
  p.headYaw *= 1 - e; p.weight = lerp(p.weight, (0.55 + 0.45 * Math.min(1, size)) * c, e); p.loose = lerp(p.loose ?? 1, 1, e); p.groove = e * size; p.act.beat = b;
  p.crouch = Math.max(p.crouch ?? 0, (0.11 + 0.10 * d) * (0.5 + 0.5 * size) * (age === 'toddler' ? 1.5 : 1) * e); p.headPitch += 0.06 * d * e; p.headTilt -= 0.07 * lag(0.12) * e;
  if (toon) { p.crouch = Math.max(p.crouch ?? 0, (0.62 + 0.5 * d) * e); p.squash *= 1 - 0.055 * d * e; p.tilt += 0.11 * lag(0.10) * e; p.headTilt -= 0.06 * lag(0.25) * e; } // vuruşta ezilir, arada uzar; baş gövdenin ardından gelir
  if (holding) return;
  p.elbow = [0, 0]; for (const i of [0, 1]) { const s = i ? -1 : 1, f = pick(j), g = pick(j + 1), A = f(lag(0.10), Math.cos(2 * Math.PI * (b - 0.06)), s), B = x > 0 ? g(lag(0.10), Math.cos(2 * Math.PI * (b - 0.06)), s) : A, v = (q) => lerp(A[q], B[q], x), N = i ? 'R' : 'L'; p[`swing${N}`] = lerp(p[`swing${N}`], v(0) * (0.5 + 0.5 * size), e); p[`arm${N}`] = lerp(p[`arm${N}`], v(1), e); p.elbow[i] = v(2) * e; }
}
/** İnsanın kendi çevresinde dönmesi: bir ayağın parmak kökünde, öteki ayak bilekte çekili; gövde önce ters yöne kurulur. */
function twirl(p, u, toon, on) { // on: dönmeye başlarken yük taşıyan ayak (1 sol, −1 sağ); o yana döner
  const e = smoothstep(0.02, 0.36, u) * (1 - smoothstep(0.68, 1, u)), wind = (toon ? -0.55 : -0.30) * smoothstep(0, 0.16, u) * (1 - smoothstep(0.16, 0.34, u));
  p.rotY += on * (Math.PI * 2 * smoothstep(0.1, 0.94, u) + wind); p.weight = lerp(p.weight, on, smoothstep(-0.02, 0.3, u) * (1 - smoothstep(0.74, 1.02, u))); p.loose = 1; p.pivot = e; p.pivotOn = on; p.toes = Math.max(p.toes ?? 0, 0.55 * e);
  if (toon) { const g = bump(clamp(u / 0.30)), f = bump(clamp((u - 0.70) / 0.30)) ** 2; p.squash *= 1 - 0.13 * g - 0.10 * f + 0.06 * e; p.crouch = Math.max(p.crouch ?? 0, 0.9 * g, 0.7 * f); p.rotY += on * 0.14 * bump((u - 0.80) / 0.20) ** 2; } // kurulurken ezilir, dönerken uzar, dururken hafifçe aşar
  p.crouch = Math.max(p.crouch ?? 0, 0.14 * bump(clamp(u / 0.34)) + 0.12 * bump(clamp((u - 0.68) / 0.32))); p.armL = lerp(p.armL, 0.95, e); p.armR = lerp(p.armR, 0.95, e); p.swingL = lerp(p.swingL, -0.5, e); p.swingR = lerp(p.swingR, -0.5, e); p.elbow = [0.8 * e, 0.8 * e];
}
/** Kameraya dönük açı (0), oyuncunun o güne dek attığı tam turlarla: gövde açısı birikir (−2π da kameraya bakar), ham açı küçültülünce karakter sırtını dönüyordu. Eylem boyunca sabittir. */
const camTurn = (C, a, act) => 2 * Math.PI * Math.round(facing(C, a, C.names.find((k) => C.actors[k] === a), locate(a, act.t1), act.t1, null).yaw / (2 * Math.PI));
/** Çizgi karakterin sıçramaya hazırlığı: eylemden önce başlar, derin çöker ve ezilir, kollar geriye gider, sonra bir yay gibi boşalır (uçuş ve iniş: 'jump' dalı ve landed()). */
function windUp(p, act, t, k, start) {
  const hop = act.type === 'hop', T0 = act.t0 + (hop ? 0.1 : 0.2) * (act.t1 - act.t0), P = Math.max(0.14, Math.min(hop ? 0.30 : 0.44, T0 - start)), q = (t - T0 + P) / P, big = hop ? 0.6 : 1; if (q <= 0 || q >= 1) return;
  const c = (q < 0.62 ? smoothstep(0, 0.62, q) : 1 - ((q - 0.62) / 0.38) ** 2) * big * k; p.squash *= 1 - 0.26 * c; p.crouch = Math.max(p.crouch ?? 0, c); p.lean += 0.14 * c; p.swingL += 0.95 * c; p.swingR += 0.95 * c; p.headPitch += 0.06 * c - 0.10 * smoothstep(0.5, 1, q) * k;
}
const LAND = { jump: 0.34, hop: 0.24 }, landLag = (act) => Math.max(0, LAND[act.type] - 0.16 * (act.t1 - act.t0));
function landed(p, act, t, k) {
  const len = act.t1 - act.t0, w = (t - act.t0 - 0.84 * len) / Math.max(LAND[act.type], 0.16 * len), big = act.type === 'hop' ? 0.6 : 1; if (w <= 0 || w >= 1) return;
  const c = big * bump(Math.pow(w, 0.55)) * k; p.squash *= 1 - (act.type === 'hop' ? 0.17 : 0.26) * big * Math.sin(Math.PI * Math.pow(w, 0.7)) * k; p.crouch = Math.max(p.crouch ?? 0, c); p.lean += 0.08 * c; if (t < act.t1) p.armL = p.armR = 0.12; p.armL += 0.5 * c; p.armR += 0.5 * c;
}
const AFTER = { jump: 0.07, hop: 0.04, cheer: 0.04, surprise: 0.03, spin: 0.04, catch: 0.03, stretch: -0.03, laugh: 0.02 };

/**
 * Bir oyuncunun t anındaki ana pozu (ikincil hareket ve tutulan eşya hariç). lite: yalnız gövde yolu (konum, yön, eylemler);
 * yüz, jest ve göz hesapları atlanır. İkincil hareket geçmişi bununla örnekler. Saf.
 */
const TOUCHING = new Set(['give', 'take', 'catch', 'pick', 'put', 'hug', 'pat', 'eat', 'drink', 'throw', 'hold', 'carry', 'open', 'close', 'door', 'knob', 'reach']); // eli bir şeye ya da birine değen eylemler
/** Soluğun fazı: hızın zamana göre toplamı. Hız `t` ile çarpılırsa, ruh hâli değişince ya da koşunun ardından soluk yavaşlarken faz sıçrar; filmin ilerisinde (t büyük) gövde her karede titrerdi. */
function breathPhase(a, t, rateOf) {
  let ph = 0; const M = a.moods ?? [];
  for (let i = 0; i < M.length && (i === 0 || M[i][0] < t); i++) { const from = i ? M[i][0] : Math.min(0, t), to = Math.min(t, M[i + 1]?.[0] ?? t); ph += rateOf(M[i][1]) * Math.max(0, to - from); }
  for (const m of a.moves) if (m.run && t > m.t1) { const d = Math.min(3, t - m.t1); ph += 3.2 * (d - d * d / 6); }
  return ph;
}
/** Gövdenin başın yönünü izlerken geride kaldığı süre (sn): yürürken sıfırdır. Saf. */
function bodyLag(a, t) { let near = 0; for (const m of a.moves) near = Math.max(near, smoothstep(m.t0 - 0.3, m.t0 - 0.1, t) * (1 - smoothstep(m.t1, m.t1 + 0.3, t))); return BODY_LAG * (1 - near); }
function poseBase(C, n, t, bpm, cam, lite) {
  const a = C.actors[n], L = locate(a, t), F0 = facing(C, a, n, L, t, cam), actor = !a.isProp, full = actor && !lite;
  const quadMe = QUAD_KINDS.includes(a.spec.kind), model = a.spec.kind === 'model', biped = actor && !quadMe && (!model || (!!a.spec.actor && !a.spec.quad));
  let yaw = F0.yaw, head = F0.head, eyeX = 0, eyeY = 0, turn = 0;
  const pitch = F0.pitch;
  if (full) {
    // Baş gövdeden önce: gövde, yönün biraz önceki değerini izler; baş dünyadaki yönünü korur. Yürürken gövde yolu izler (gecikme yok).
    const Fb = facing(C, a, n, locate(a, t - BODY_LAG), t - BODY_LAG, cam), lag = bodyLag(a, t), near = 1 - lag / BODY_LAG;
    turn = wrap(F0.yaw - Fb.yaw) / BODY_LAG;
    if (lag > 1e-3) { const Fl = near > 0 ? facing(C, a, n, locate(a, t - lag), t - lag, cam) : Fb; yaw = Fl.yaw; head = clamp(wrap(F0.yaw + F0.head - yaw), -GAZE.head, GAZE.head); }
    // Gözler baştan önce: bakışın biraz sonraki yönüne şimdiden kayar.
    const Fe = facing(C, a, n, locate(a, t + EYE_LEAD), t + EYE_LEAD, cam);
    eyeX = wrap(Fe.yaw + Fe.head - F0.yaw - F0.head); eyeY = Fe.pitch - F0.pitch;
  }
  // Ruh hali ve geçişi: son değişim anından beri MOOD_EASE geçmediyse önceki ruh hali (from) ve harman oranı (k) poza yazılır.
  const mood = actor ? moodAt(a, t) : 'normal', cut = full ? lastMoodCut(a, t) : null;
  let moodFrom = null, moodK = 1;
  if (cut && t - cut.tc < MOOD_EASE && cut.before !== mood) { moodFrom = cut.before; moodK = smoothstep(0, 1, (t - cut.tc) / MOOD_EASE); }
  let visible = 1;
  for (const [vt, v] of a.vis) if (t >= vt) visible = v;
  // Konuşma: çene açıklığı ve ağız biçimi replik yazısından gelir (dudak izi), sesin zarfı açıklığı ölçekler.
  let mouth = 0, talk = 0, vis = null; // talk: replik sürerken 1 (yumuşak kenarlı); ağzı olmayan modeller konuşmayı bununla oynar
  if (full) for (const l of a.lines) {
    if (t < l.start - 0.4 || t > l.end + 0.5) continue;
    const env = l.mouth(t);
    talk = Math.max(talk, smoothstep(l.start - 0.05, l.start + 0.2, t) * (1 - smoothstep(l.end - 0.1, l.end + 0.2, t)));
    if (!l.track) { mouth = Math.max(mouth, env); continue; }
    const S = mouthShape(l.track, ((t - l.start) / (l.end - l.start)) * l.track.total);
    const o = S[0] * (l.file ? Math.pow(clamp(env), 0.6) : 0.72 + 0.28 * env); // kayıtlı seste sessiz yerde ağız kapanır
    if (!vis || o > mouth) vis = { w: S[1], t: S[2], g: S[3] };
    mouth = Math.max(mouth, o);
  }
  const s3 = a.own * 3, sc = full ? saccade(a.self, t) : null;

  const p = {
    x: L.x, z: L.z, y: 0, rotY: yaw, headYaw: head, visible: !!visible,
    walk: { phase: L.phase, amount: L.amount, run: L.run },
    squash: biped ? 1 + mouth * 0.012 : 1 + 0.014 * Math.sin(t * 2.3 + a.seed) + mouth * 0.02,
    headPitch: pitch - mouth * 0.04, headTilt: 0.03 * Math.sin(t * 0.9 + s3),
    topper: 0, armL: 0.12, armR: 0.12, swingL: 0, swingR: 0, tilt: 0, lean: 0,
    face: { mood, mouth, blink: 0, lookX: clamp(head * 1.2, -1, 1), lookY: clamp(pitch * 1.6, -1, 1) },
    emote: null, time: t,
  };
  if (full) {
    const f = p.face, tense = mood === 'wow' ? 0.3 : 1; // şaşkınken göz gezinmez
    f.blink = blinkAt(a.blinks ?? [], t);
    f.lookX = clamp(head * 0.9 + eyeX * 2.2 + sc[0] * tense * (talk > 0.5 ? 0.6 : 1), -1, 1);
    f.lookY = clamp(pitch * 1.6 + eyeY * 2 + sc[1] * tense, -1, 1);
    if (vis) f.vis = vis;
    const [br, bs] = browAt(a, t);
    f.brow = { raise: br, slant: bs };
    const lk = (C.pupilK ??= pupilLight(C.set)), pt = (PUPIL[mood] ?? 1) * lk, pf = cut ? (PUPIL[cut.before] ?? 1) * lk : pt, tau = cut ? t - cut.tc : 9;
    f.pupil = pt + (pf - pt) * Math.exp(-9 * tau) * Math.cos(15 * tau); // değişimde yaylanır: şaşkınlıkta bir an fazla büyür
  }
  // Nefes: göğüs iner kalkar; üzgünken derin ve ağır, kızgınken sık, koşudan sonra soluk soluğa. Ağırlık: ayakta dururken
  // bir bacaktan ötekine geçer (kalça yana kayar, omuzlar ters yöne eğilir). Hiçbir poz taş gibi durmaz.
  if (actor) {
    let pant = 0;
    for (const m of a.moves) if (m.run && t > m.t1 && t < m.t1 + 3) pant = Math.max(pant, 1 - (t - m.t1) / 3);
    const quadReal = a.leg?.quad && a.spec.style === 'real', rateOf = (q) => (q === 'scared' ? (quadReal ? 6.2 : 3.6) : q === 'angry' ? 3.3 : q === 'sad' || q === 'sleepy' ? 1.5 : q === 'happy' ? 2.5 : 2.1), b0 = Math.sin(breathPhase(a, t, rateOf) * (a.spec.kind === 'person' ? 0.80 + 0.28 * ownBeat(a.own) : 1) /* herkesin soluğu kendi hızında: aynı hızda soluyanlar kilitleniyordu */ + a.own * 2);
    p.breath = (mood === 'sad' ? 1.5 : mood === 'wow' ? 0.5 : mood === 'scared' && quadReal ? 0.75 /* korkan hayvan sık ve sığ solur */ : 1) * (1 + 1.6 * pant) * (mood === 'sad' ? b0 * (0.6 + 0.4 * b0) : b0); // üzgün: uzun iç çekiş
    let g = 1, gm = 1; if (a.spec.kind === 'person' || isToon(a)) { for (const m of a.moves) g = Math.min(g, t < m.t0 ? smoothstep(0.1, 0.75, m.t0 - t) : smoothstep(0.1, 0.9, t - m.t1)); gm = g; if (isToon(a)) for (const x of a.acts) if (TOON_ACTS.has(x.type) || x.type === 'fall') g = Math.min(g, t < x.t0 + 0.06 ? 1 - smoothstep(x.t0 - 0.42, x.t0 + 0.06, t) : smoothstep(x.t1 - 0.05, x.t1 + 0.6, t)); /* gövdesiyle oynayan iki ayağının üstündedir: ağırlık değiştikçe ayağı kalkıp inmez */ p.loose = g; } // boştaki ayak yola çıkmadan yerine döner, varınca yeniden gevşer
    p.weight = weightShift(a.own, t, a.spec.kind !== 'person') * Math.min(gm, 1 - L.amount); // yola çıkmadan iki ayağa dağılır, varınca yavaşça bir bacağa geçer
    if (p.weight) for (const x of a.pats ?? []) p.weight *= 1 - smoothstep(x.t0 - 0.9, x.t0 - 0.1, t) * (1 - smoothstep(x.t1, x.t1 + 0.7, t)); // okşanan düz durur: omzu, uzanan elin altından kaçmaz
    if (a.spec.kind === 'person' || isToon(a)) for (const x of a.acts) if (a.spec.kind === 'person' ? !TIMED.has(x.type) && x.type !== 'dance' && x.type !== 'spin' : TOUCHING.has(x.type)) p.weight *= 1 - (AIRBORNE.has(x.type) ? smoothstep(x.t0 - 0.62, x.t0 - 0.04, t) /* iki ayağından sıçrar */ : smoothstep(x.t0 - 0.32, x.t0 + 0.28, t)) * (1 - smoothstep(x.t1 - 0.28, x.t1 + 0.42, t)); // vermek, almak, kaldırmak: ağırlık eylemden önce iki ayağa dağılmaya başlar; eylemin zarfıyla dört karede dağılınca boştaki ayak bir karede yerine sıçrıyordu
    if (a.spec.kind === 'person') { // dururken baş da taş gibi kalmaz: iki yavaş salınımla azıcık gezer, arada bir (3,1 sn'lik dilimlerin ~%45'inde) kısa bir an yana ve aşağı kaçar, döner
      const st = 1 - L.amount, q = t / 3.1 + a.own * 0.37, k = Math.floor(q), d = (q - k) * 3.1 - 1.2 * hash2(a.own + 7, k), gl = hash2(a.own + 3, k * 1.3) < 0.45 ? smoothstep(0, 0.28, d) * (1 - smoothstep(0.62, 1.05, d)) : 0, sg = hash2(a.own + 5, k) < 0.5 ? -1 : 1;
      p.headYaw = (p.headYaw ?? 0) + st * (0.028 * Math.sin(t * 0.71 + a.own * 1.7) + 0.016 * Math.sin(t * 1.63 + s3) + sg * 0.13 * gl);
      p.headPitch = (p.headPitch ?? 0) + st * (0.02 * Math.sin(t * 0.53 + a.own * 2.9) + 0.05 * gl);
    }
    p.armL += 0.014 * Math.sin(t * 1.3 + a.own); p.armR += 0.014 * Math.sin(t * 1.1 + s3);
  }
  // Yürüyüş: tarz, adım ve gidiş yönü karaktere iletilir (ayaklar gidiş yönünde basar, gövde kameraya dönük kalabilir).
  // Hızlanırken öne, yavaşlarken geriye eğilir; koşudan önce geri çekilir; durunca bir kez öne yaylanıp oturur; dönerken içe yatar.
  let wl = 0;
  const mv = L.move;
  if (a.spec.kind === 'person' || (a.leg?.quad && a.spec.style === 'real')) { // ilk adımdan önce ağırlık basacak ayağa geçer: yana kayma, ayağın kalkmasından 3-4 kare önce başlar
    const nx = a.moves.find((m) => m.t0 > t && !m.legacy), pre = Math.max(nx && !nx.few /* kısa yürüyüşün ağırlığını adım takvimi taşır: önceki yürüyüş biterken pay yükselip bir karede siliniyordu */ && nx.t0 - t < (a.spec.kind === 'person' ? 0.34 : 0.2) ? smoothstep(nx.t0 - (a.spec.kind === 'person' ? 0.34 : 0.2), nx.t0 - 0.03, t) : 0, mv && !mv.legacy && !mv.few /* kısa yer değiştirmenin ardından yürüyen ağırlığını onun sonunda toplar: ilk adımda bir karede sıfırlanıyor, kalça boyun yirmide biri kadar atlıyordu */ ? 1 - smoothstep(mv.hold * (mv.t1 - mv.t0) + 0.5 * mv.in, mv.hold * (mv.t1 - mv.t0) + mv.in, t - mv.t0) : 0);
    if (pre > 0) { p.walk.pre = pre; if (nx && nx.t0 - t < 0.34 ? nx.run : mv?.run) p.walk.preRun = pre; /* gerçekçi hayvan koşudan önce arka ayaklarına yüklenir (beast.js) */ if (p.weight && a.spec.kind !== 'person') p.weight *= 1 - pre; }
  }
  if (mv && !mv.legacy) {
    const G = GAITS[mv.gait] ?? GAITS.walk, len = mv.t1 - mv.t0, tau = t - mv.t0, Tr = Math.max(0.05, mv.ramp * len), Th = mv.hold * len, Tw = mv.wind * len;
    Object.assign(p.walk, { gait: mv.gait, F: mv.F * strideScale(L.phase - L.from, mv), span: [L.from, L.from + mv.turns] /* yürüyüşün ilk ve son fazı: ayak, duruş genişliğinden yürüyüş izine havadayken geçer (person-body.js) */, duty: mv.duty, over: mv.over ?? 1, pace: mv.turns / Math.max(0.2, len * (1 - (mv.hold ?? 0))) /* yerinde dönüşe giden süre adımlara kalmaz */, /* adımın hızı (radyan/sn): aceleci adımda bacak bir karede açılıp kapanmasın diye poz bunu bilir */ dir: pathHeading(mv.path, L.along), quadGait: mv.quadGait, ...(a.spec.kind === 'person' && !mv.path.straight && { curve: wrap(pathHeading(mv.path, L.along + 0.12 / Math.max(0.1, mv.path.len)) - pathHeading(mv.path, L.along - 0.12 / Math.max(0.1, mv.path.len))) / 0.24 /* ±0,12 birimlik yaydan: dar aralıkta (yolun ±%2'si) son yayın ucunda bir karede sıfırlanıyor, kalkan ayak yana 10 cm atlıyordu */ * (a.spec.scale ?? 1) }), /* insan: yolun eğriliği, basan ayak dönüşte de yerinde kalır */ ...(quadMe && { plan: { from: L.from, turns: mv.turns } }) });
    wl = G.lean * L.amount * (a.spec.kind === 'person' && a.leg?.speed && !mv.run ? 0.4 + 0.6 * clamp(mv.dist / Math.max(0.2, len * (1 - (mv.hold ?? 0))) / a.leg.speed, 0.3, 1.8) : 1) /* insan hızına göre eğilir: ağır yürüyen dik, acele eden öne eğik */ + (a.spec.kind === 'person' ? 0 /* insanınki aşağıda: moveBody */ : (mv.run ? 0.15 : 0.07) * bump(clamp((tau - Th) / Tr)) - (mv.run ? 0.17 : 0.08) * bump(clamp((mv.t1 - t) / Tr)));
    if (Tw > 0 && tau > Th - Tw && tau < Th + 0.1) { const k = bump((tau - Th + Tw) / (Tw + 0.1)); wl -= 0.2 * k; p.squash *= 1 - 0.08 * k; if (biped) p.swingL = p.swingR = 0.55 * k; } // koşu hazırlığı: çök, geri çekil
    p.walk.bank = clamp(-0.05 * turn, -0.13, 0.13) * L.amount;
    if (mv.few) { p.walk.few = p.walk.amount; p.walk.amount = 0; } /* ayaklar adım takviminden gelir (poseOf → turnSteps) */ if (quadMe) wl = 0.08 * L.amount; // dört ayaklıda öne eğilme "önünü indir" demektir: yürürken yalnız eski, hafif eğim
  } else if (mv) wl = L.amount * 0.08;
  if (a.spec.kind === 'person') { // kalkış ve duruş: her hareketin payı ayrı ayrı toplanır (person-move.js → moveBody); süresi ve büyüklüğü yaşa, yapıya, ruh haline ve kişiye göre değişir
    const who = (a.gaitWho ??= personaOf(Math.floor(hash2(a.self, 4.7) * 1e9)), a.gaitWho), rest = (1 - (p.sit ?? 0)) * (1 - (p.lie ?? 0)) * (seated(a.spec) ? 0 : 1); let phE = 0, hands = 1; for (const x of a.acts) if (t > x.t0 - 0.35 && t < x.t1 + 0.5) hands = Math.min(hands, t < x.t1 ? 1 - smoothstep(x.t0 - 0.35, x.t0 - 0.02, t) : smoothstep(x.t1, x.t1 + 0.5, t)); // eli iş gören kişinin kolları duruşun salınımını bırakır
    for (const m of a.moves) { phE += m.turns ?? 0; if (m.legacy || !m.path || t < m.t0 - 1 || t > m.t1 + 4 || rest <= 0) continue; const len = m.t1 - m.t0, go = m.t0 + m.hold * len, B = moveBody({ go, end: m.t1, ramp: m.ramp * len, v: clamp(m.path.len / Math.max(0.2, m.t1 - go) / (a.leg?.speed || 1), 0.1, 1.5) * clamp(m.path.len / (0.9 * (a.spec.scale ?? 1))), ph: phE, now: L.phase, run: m.run, out: m.out, G: GAITS[m.gait] ?? GAITS.walk, few: !!m.few }, t, startOf(a.spec, who, mood)); if (!B) continue; wl += B.lean * rest; if (B.low > 0) p.walk.arms = Math.max(p.walk.arms ?? 0, B.low * rest * hands); if (m.F != null && !m.few && !seated(a.spec)) p.walk.carry = Math.max(p.walk.carry ?? 0, B.carry * m.F * (m.run ? 2 : 1)); p.headPitch = (p.headPitch ?? 0) + B.head * rest; p.crouch = Math.max(p.crouch ?? 0, 0) + 0.3 * B.kn * rest; p.swingL += B.arm[0] * rest * hands; p.swingR += B.arm[1] * rest * hands; }
  } else for (const m of a.moves) { const tau = t - m.t1; const own = biped && isToon(a) ? 0.8 + 0.45 * hash2(a.own, 6.1) : 1; /* iki çizgi karakter aynı anda durunca aynı yaylanmaz */ if (tau > 0 && tau < 0.7 && !m.legacy) { wl += settle(tau, (m.run ? 0.1 : 0.045) * own, 14 / own, 6); p.squash *= 1 - settle(tau, (m.run ? 0.04 : 0.016) * own, 14 / own, 6); }
    const d = t - m.t0 - m.hold * (m.t1 - m.t0); if (biped && isToon(a) && !m.legacy && !m.run && !m.few && d > -0.42 && d < 0.08) { const k = smoothstep(-0.34 - 0.08 * own, -0.14, d) * (1 - smoothstep(-0.1, 0.08, d)) * clamp(m.dist / 1.2) * (1 - (p.sit ?? 0)); wl -= 0.07 * own * k; p.squash *= 1 - 0.025 * own * k; } } // yola çıkmadan önce bir an geri yaslanır ve çöker
  // Yerinde dönüş: gövde büyük bir açıyla dönerken ayaklar kaymaz, iki küçük adım atılır (faz tam bir döngü ilerler, yani aynı yere döner).
  // Çizgi karakterler ayaklarını sırayla kaldırıp yeni yönde basar (bkz. poseOf → turnSteps); ötekiler (insan, iskeletli model) yerinde iki adım atar.
  if (actor && !plants(a.spec)) for (const m of a.moves) {
    const st = m.swing && t > m.t0 - m.pre && t < m.te ? [m.t0 - m.pre, m.te, m.swing] : m.endSwing && t > m.t1 && t < m.t1 + TURN_BACK ? [m.t1, m.t1 + TURN_BACK, m.endSwing] : null;
    if (!st) continue;
    const u = (t - st[0]) / (st[1] - st[0]), w = 0.75 * st[2] * smoothstep(0, 0.2, u) * (1 - smoothstep(0.8, 1, u));
    if (w > p.walk.amount) { p.walk.phase += Math.PI * 2 * smoothstep(0, 1, u); if (p.walk.run) p.walk.runK = p.walk.amount / w; /* yerinde dönüş adımı yürüyüştür: koşu başlarken klip bir karede koşuya geçmez, koşunun payı kadar karışır (modelactor.js) */ p.walk.amount = w; if (!m.legacy) Object.assign(p.walk, { gait: 'walk', F: 0.03, duty: 0.55, dir: yaw, quadGait: 'walk' }); }
  }
  p.lean = wl; p.walk.lean = wl;
  if (talk > 0) p.talk = talk;
  if (moodFrom) { p.face.from = moodFrom; p.face.k = moodK; }
  if (actor) for (const [m, k] of moodFrom ? [[moodFrom, 1 - moodK], [mood, moodK]] : [[mood, 1]]) {
    const B = MOOD_BODY[m]; if (!B) continue;
    const calm = k * (1 - L.amount * 0.6), sd = Math.sin(a.own * 5) >= 0 ? 1 : -1;
    p.lean += B[0] * calm; p.headPitch += B[1] * calm; p.headTilt += B[2] * calm * sd; p.headYaw += B[3] * calm * sd; p.squash *= 1 + (B[4] - 1) * calm;
    p.face.blink = Math.max(p.face.blink, B[5] * k); p.face.lookY = clamp(p.face.lookY + B[6] * k, -1, 1);
    if (m === 'scared') p.x += 0.006 * Math.sin(t * 47) * k; // ince titreme
    if (m === 'sleepy') p.headPitch += 0.07 * k * Math.max(0, Math.sin(t * 0.9 + a.own)) ** 3; // başı düşer, toparlar
  }
  const rest = resting(a, t), chair = rest.seat, flat = a.spec.kind === 'person' ? rest.flat : 0; let sit = rest.sit;
  if (chair && sit > 0) { // gövde oturağın yönünde kalır, artan dönüşü baş alır
    const d = seatedTurn(C, a, n, chair, p.rotY), y = chair.yaw + (a.spec.kind === 'person' ? 0.22 * Math.tanh(d / 0.7) : clamp(d, -0.22, 0.22)), r = p.rotY + wrap(y - p.rotY) * sit;
    p.headYaw = clamp(p.headYaw + (d - (y - chair.yaw)) * sit, -1.05, 1.05); /* baş, gövdenin döndüğü yandan bakar: hedef tam arkadan geçerken tek karede öteki omza atlamaz */ p.rotY = r; p.x += (chair.x - L.x) * sit; p.z += (chair.z - L.z) * sit; p.seat = chair.h; if (a.spec.kind === 'person') { p.desk = deskOf(C, chair, a.seatDims.H); if (chair.kind === 'armchair') p.armrest = { x: 0.50 * chair.h / 0.6, y: 0.19 * chair.h / 0.6 }; /* kolçağın üstü (interior-furniture.js → sofa: oturaktan 0,19 yukarıda, ortadan 0,55 yanda) */ }
  }
  if (flat > 0) { if (rest.bed) { const b = rest.bed; p.x = lerp(p.x, b.x, flat); p.z = lerp(p.z, b.z, flat); if (!b.side) p.narrow = 1; if (b.rise) p.rise = b.rise; p.y += b.h * flat + (rest.edge ? 0.10 : 0.25) * Math.sin(flat * Math.PI); if (rest.edge) { p.seat = Math.max(0, chair.h - b.h * flat); p.bedded = flat; } } p.lie = flat; sit = Math.max(sit, flat); p.rotY += wrap(rest.yaw - p.rotY) * flat; }
  if (rest.lean > 0 && isToon(a)) { p.lean += 0.55 * rest.lean; p.headPitch -= 0.18 * rest.lean; } // çizgi karakter de oturup kalkarken öne eğilir: ağırlık ayakların üstünde kalır, dümdüz inip fırlamaz
  if (sit > 0) { p.sit = sit; if (rest.down) p.sitDown = 1; if (chair && a.spec.kind === 'person') p.sitLean = rest.lean; p.y -= (quadMe || (model && !modelSits(a.spec)) ? 0 : a.leg?.sit ?? 0.3 /* çizgi karakter yere oturur (character.js → legOf) */) * sit; p.walk.amount *= 1 - sit; if (p.weight) p.weight *= 1 - sit; }
  let holding = null, holdT = 0, holdMode = null, held = null, gripT = 0; // gripT: eşyanın ele ilk geldiği an. Elindekini başka türlü tutmaya geçen (`hold`, `carry`) parmaklarını yeniden açmaz: tutuş bir karede sıçrıyordu
  for (const [ht, h, hm] of a.holds) if (t >= ht) { if (holding && !h) held = { n: holding, mode: holdMode }; if (h !== holding) gripT = ht; holding = h; holdT = ht; holdMode = hm; }
  const holdKind = holding ? C.actors[holding].spec.kind : null;
  if (!holding && held && a.spec.kind === 'person' && (t - holdT < HOLD_T || a.acts.some((x) => (x.type === 'give' || x.type === 'put' || x.type === 'throw') && holdT >= x.t0 && holdT < x.t1 && t < x.t1))) p.hold = { kind: C.actors[held.n].spec.kind, mode: held.mode, scale: C.actors[held.n].spec.scale ?? 1, k: 1 - io(clamp((t - holdT) / HOLD_T)) }; // eller, kollar inene kadar açılır
  if (holding && a.spec.kind === 'person') p.hold = { kind: holdKind, mode: holdMode, scale: C.actors[holding].spec.scale ?? 1, k: a.acts.some((x) => (x.type === 'take' || x.type === 'pick') && x.tc === holdT) ? 1 : io(clamp((t - gripT) / HOLD_T)) }; // k: tutuşun yerleşmesi (0–1); insan: elleri eşyaya göre açar
  // Oturup kitap tutan okur: kitap kucağa doğru iner, baş ve gözler sayfaya eğilir. Konuşurken ve birine bakarken başını kaldırır.
  if (p.hold && holding && holdKind === 'book' && holdMode !== 'carry' && (p.sit ?? 0) > 0) { let busy = 0; for (const l of a.lines) busy = Math.max(busy, smoothstep(l.start - 0.35, l.start - 0.05, t) * (1 - smoothstep(l.end + 0.1, l.end + 0.5, t))); for (const x of a.acts) if (x.type !== 'hold' && x.type !== 'sit') busy = Math.max(busy, smoothstep(x.t0 - 0.3, x.t0, t) * (1 - smoothstep(x.t1, x.t1 + 0.4, t))); const r = clamp(p.sit) * p.hold.k * (1 - busy); p.hold.read = r; p.headPitch += 0.40 * r; p.face.lookY = clamp(p.face.lookY + 0.55 * r, -1, 1); }
  if (a.spec.kind === 'person') for (const x of a.acts) if ((x.type === 'take' || x.type === 'pick') && t >= x.t0 && t < x.tc && !holding) { const q = C.actors[x.prop].spec; p.hold = { kind: q.kind, mode: null, soon: true, scale: q.scale ?? 1, k: smoothstep(x.t0 + 0.06, lerp(x.t0, x.tc, 0.92), t) }; } // el, eşyaya onu kavrayacak biçimde uzanır
  for (const [l0, l1] of a.laps ?? []) if (t > l0 && t < l1 + 0.9) p.lap = { ph: ((t - l0 + 0.02) * CHEW) % 1, k: smoothstep(l0, l0 + 0.3, t) * (1 - smoothstep(l1, l1 + 0.9, t)) }; // ph: son dil darbesinden beri geçen pay (0: dil suya değdi)
  if (a.bites.length) { let e = 0; for (const b of a.bites) { if (t < b.t0) break; e = b.from + ((b.to - b.from) * Math.min(b.n, Math.floor((t - b.t0) / b.each) + 1)) / b.n; } p.eaten = e; }

  // Jestler ve dinleyen tepkileri (bkz. planActing). Kollar yalnız boştaysa oynar; baş ve kaşlar her zaman.
  if (full) {
    const br = p.face.brow, free = biped && !holding && sit < 0.5;
    for (const g of a.gest) {
      if (t < g.t0 || t > g.t1) continue;
      const e = smoothstep(g.t0, g.t0 + 0.17, t) * (1 - smoothstep(g.t1 - 0.3, g.t1, t)), d = t - g.t0, arms = free && g.arms !== false && a.spec.kind !== 'person', sd = g.side ?? 1;
      switch (g.type) {
        case 'beat': p.headPitch += 0.07 * e; br.raise += 0.12 * e; if (arms) { if (sd > 0) { p.swingL -= 0.24 * e; p.armL += 0.1 * e; } else { p.swingR -= 0.24 * e; p.armR += 0.1 * e; } } break;
        case 'ask': p.headTilt += 0.15 * e * sd; br.raise += 0.7 * e; p.lean += 0.04 * e; if (arms) { p.swingR -= 0.62 * e; p.armR += 0.42 * e; p.swingL -= 0.26 * e; p.armL += 0.2 * e; } break;
        case 'bang': p.y += 0.05 * bump(d / 0.32) * (1 - clamp(p.sit ?? 0)); p.squash *= 1 + 0.05 * e; br.raise += 0.5 * e; p.lean += 0.05 * e; p.face.pupil += 0.08 * e; if (arms) { p.armL += 0.85 * e; p.armR += 0.85 * e; p.swingL -= 0.3 * e; p.swingR -= 0.3 * e; } break;
        case 'no': p.headYaw += 0.19 * e * Math.sin(d * 14.5); br.raise -= 0.15 * e; break;
        case 'yes': p.headPitch += 0.17 * e * (0.5 - 0.5 * Math.cos(d * 16.3)); br.raise += 0.2 * e; break;
        case 'you': p.lean += 0.05 * e; if (arms) { p.swingR -= 1.28 * e; p.armR += 0.06 * e; } else p.headPitch += 0.05 * e; break;
        case 'me': p.headTilt += 0.06 * e * sd; if (arms) { p.swingR -= 0.85 * e; p.armR -= 0.38 * e; } break;
        case 'big': br.raise += 0.4 * e; p.squash *= 1 + 0.03 * e; if (arms) { p.armL += 1.0 * e; p.armR += 1.0 * e; p.swingL -= 0.15 * e; p.swingR -= 0.15 * e; } break;
        case 'hi': p.headTilt += 0.1 * e; br.raise += 0.3 * e; if (arms) p.armL += e * (1.65 + 0.26 * Math.sin(d * 15)); break;
        case 'hmm': p.headTilt += 0.14 * e * sd; p.face.lookY = clamp(p.face.lookY - 0.6 * e, -1, 1); p.face.lookX = clamp(p.face.lookX + 0.35 * e * sd, -1, 1); if (arms) { p.swingR -= 1.7 * e; p.armR -= 0.26 * e; } break;
        case 'whisper': p.lean += 0.12 * e; p.headPitch += 0.1 * e; p.face.mouth *= 1 - 0.4 * e; br.raise += 0.25 * e; if (arms) { p.swingR -= 2.05 * e; p.armR -= 0.3 * e; } break;
      }
    }
    for (const g of a.react) {
      if (t < g.t0 || t > g.t1) continue;
      const e = smoothstep(g.t0, g.t0 + 0.2, t) * (1 - smoothstep(g.t1 - 0.3, g.t1, t)), d = t - g.t0, k = g.amp ?? 1;
      if (g.type === 'listen') { p.headTilt += 0.05 * k * e * g.side; p.lean += 0.02 * k * e; br.raise += 0.12 * k * e; if (a.leg?.quad && g.who && C.actors[g.who]) { const o = locate(C.actors[g.who], t); p.heard = { k: e, dir: wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.rotY - (p.headYaw ?? 0)) }; } /* dört ayaklı: kulak konuşana döner (beast.js) */ }
      else if (g.type === 'nod') p.headPitch += 0.13 * k * e * (0.5 - 0.5 * Math.cos(d * 17));
      else if (g.type === 'tilt') { p.headTilt += 0.12 * e * g.side; br.raise += 0.4 * e; }
      else if (g.type === 'perk') { br.raise += 0.5 * k * e; p.squash *= 1 + 0.025 * k * e; p.face.pupil += 0.06 * k * e; }
    }
  }
  if (holding && quadMe && CARRY_MODE[holdKind] === 'mouth') { if (a.spec.style === 'real') p.hold = { kind: holdKind, n: holding, k: io((t - holdT) / 0.3) }; else p.face.mouth = Math.max(p.face.mouth, 0.3 * io((t - holdT) / 0.3)); } // ağzında taşır: çene aralanır (gerçekçi hayvanda eşyanın kalınlığı kadar)
  // Tutma pozları: her alma ve bırakma, kolları önceki duruştan HOLD_T'de taşır (tek karede atlamaz).
  if (a.holds.length) {
    const free = [p.armL, p.armR, p.swingL, p.swingR, 0, 0, 0]; let q = free;
    for (const [ht, h, hm] of a.holds) { if (t < ht) break; const to = holdArms(h && C.actors[h].spec.kind, hm, quadMe, free), k = ht <= C.start ? 1 : smoothstep(0, HOLD_T, t - ht); q = q.map((v, i) => lerp(v, to[i], k)); }
    [p.armL, p.armR, p.swingL, p.swingR] = q; p.lean += q[6]; if (q[4] > 0) p.armLock = q[4]; if (q[5] > 0) p.armLockL = q[5];
    { const g = holding ? { n: holding, mode: holdMode } : held; if (q[4] > 0 && g && isToon(a) && g.mode !== 'carry' && CUP_ARMS[C.actors[g.n].spec.kind] == null) p.gripR = C.propR?.[g.n]; } // çizgi karakter: eller eşyanın iki yanına kapanır (character.js)
  }
  // armLock / armLockL: eşyayı tutan kol(lar) yürürken ve koşarken sallanmaz, eşyanın üstünde kalır (bkz. character.js apply).

  // Biten eylemin ardından yaylanma: poz bir anda donmaz.
  if (isToon(a)) for (const act of a.acts) if ((act.type === 'jump' || act.type === 'hop') && (p.sit ?? 0) < 0.5) windUp(p, act, t, 1 - L.amount, C.start);
  if (a.spec.kind !== 'person' && !quadMe) for (const act of a.acts) if (act.type === 'jump' || act.type === 'hop') landed(p, act, t, 1 - L.amount);
  for (const act of a.acts) { const tau = t - act.t1 - (!quadMe && (act.type === 'jump' || act.type === 'hop') ? landLag(act) : 0); if (tau > 0 && tau < 0.5 && AFTER[act.type] && !(a.spec.kind === 'person' && (act.type === 'jump' || act.type === 'hop' || act.type === 'cheer')) /* insanın inişini dizleri emer (aşağıda) */) p.squash *= 1 + settle(tau, AFTER[act.type]); }
  if (a.spec.kind === 'person') for (const act of a.acts) if ((act.type === 'jump' || act.type === 'hop') && (p.sit ?? 0) < 0.5) leap(p, a, act, t, 1 - L.amount, C.start);
  // Okşanan: p.patted = { k: 0–1 (el değerken 1), t: elin değdiği andan beri geçen süre (sn), by: okşayan, dir: okşayanın yönü (gövdeye göre radyan; 0 önünde, + solunda) }.
  // Tepkiyi oyuncunun kendisi oynar (gerçekçi hayvan: beast.js); burada yalnız ölçü verilir.
  if (full && a.leg?.quad) animalSense(C, n, a, p, t, cam);
  for (const x of a.pats ?? []) if (t > x.t0 - 0.35 && t < x.t1 + 0.7) { const o = locate(C.actors[x.by], t); p.patted = { k: smoothstep(x.t0 - 0.35, x.t0 + 0.1, t) * (1 - smoothstep(x.t1, x.t1 + 0.7, t)), t: t - x.t0, by: x.by, dir: wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.rotY) }; if (x.eye) p.headYaw = (p.headYaw ?? 0) * (1 - p.patted.k) - 0.62 * p.patted.k * Math.sign(p.patted.dir || 1); /* yüzleri aynı yükseklikte: burnunu boynunu okşayan çocuktan öteye çevirir */ }
  for (const x of a.pats ?? []) if (x.bow && t > x.t0 - 1.1) { const R = Math.max(x.t1 + 0.1, Math.min(C.actors[x.by].moves.find((m) => m.t0 > x.t1 - 0.1)?.t0 ?? 1e6, ...[...a.moves, ...a.acts].map((m) => m.t0 - 1.2).filter((q) => q > x.t1 - 1.3))); /* okşayan yanında durdukça başını kaldırmaz (burnu onun yüzüne çıkardı); o uzaklaşınca ya da hayvanın kendi işi başlayınca doğrulur */ if (t > R + 1.2) continue; const k = smoothstep(x.t0 - 1.1, x.t0 - 0.1, t) * (1 - smoothstep(R, R + 1.2, t)); if (k > (p.graze ?? 0)) { p.graze = k; p.grazeY = Math.max(0.05, x.bow - 2.65 * (a.shape.headR ?? 0.2)); } } // başını indirir (p.bow değil otlama pozu: boyun zemine değil bu yüksekliğe iner)
  // Peşinden giden, yürürken ara sıra lidere bakar (dört beş saniyede bir, bir saniye kadar).
  { const tl = L.move?.tail; if (tl && L.amount > 0.3 && !a.isProp) { const o = locate(C.actors[tl.who], t), ph = (t * 0.23 + a.seed * 0.37) % 1, g = smoothstep(0.02, 0.10, ph) * (1 - smoothstep(0.22, 0.32, ph)) * L.amount, up = ((C.heights?.[tl.who] ?? 2) - (C.heights?.[n] ?? 2)) / Math.max(0.4, Math.hypot(o.x - p.x, o.z - p.z)); const ang = wrap(Math.atan2(o.x - p.x, o.z - p.z) - p.rotY), back = 1 - smoothstep(2.0, 2.9, Math.abs(ang)); /* lider tam arkadayken bakılmaz: açı ±π'de taraf değiştirirken baş tek karede öbür yana fırlıyordu (ölçülen: −0,61 → +0,72 rad) */ p.headYaw = clamp((p.headYaw ?? 0) + clamp(ang, -1.05, 1.05) * 0.85 * g * back, -1.3, 1.3); p.headPitch = (p.headPitch ?? 0) - clamp(Math.atan(up) * 0.4, -0.25, 0.32) * g * back; } }
  const spareLeft = () => !!holding && holdMode !== 'carry' && !!GRIP[holdKind];
  for (const act of a.acts) {
    if (t < act.t0 || t >= act.t1) continue;
    const u = (t - act.t0) / (act.t1 - act.t0), len = act.t1 - act.t0, slowLie = act.type === 'sleep' && a.leg?.quad && a.spec.style === 'real' /* gerçekçi hayvan yarım saniyede devrilmez: yatması ve kalkması bir saniyeyi bulur */, rin = (slowLie ? clamp(0.3 * len, 0.5, 1.5) : act.type === 'hug' && a.spec.kind === 'person' ? clamp(0.26 * len, 0.3, 0.55) : a.spec.kind === 'person' && ARM_UP.has(act.type) ? clamp(0.24 * len, 0.30, 0.5) /* insan kolunu başının üstüne 0,3 sn'den kısa sürede kaldırmaz (ölçülen: el 1,2 m'yi 3 karede alıyordu) */  : act.type === 'wave' ? clamp(0.2 * len, 0.28, 0.5) /* el, beş karede değil sekizde kalkar */ : clamp(0.15 * len, 0.16, 0.5)) / len, rout = (slowLie ? clamp(0.25 * len, 0.5, 1.2) : act.type === 'hug' ? clamp(0.25 * len, 0.2, 0.75) : a.spec.kind === 'person' && ARM_UP.has(act.type) ? clamp(0.2 * len, 0.28, 0.5) : act.type === 'wave' ? clamp(0.22 * len, 0.3, 0.5) /* el, kalktığı gibi iner */ : clamp(0.15 * len, 0.2, 0.5)) / len, joinA = slowLie && a.acts.some((x) => x.type === 'sleep' && Math.abs(x.t1 - act.t0) < 0.05), joinB = slowLie && a.acts.some((x) => x.type === 'sleep' && Math.abs(x.t0 - act.t1) < 0.05) /* art arda uyku adımları tek uykudur: hayvan arada kalkıp yeniden yatmaz */, env = (joinA ? 1 : smoothstep(0, Math.min(rin, 0.45), u)) * (joinB ? 1 : 1 - smoothstep(Math.max(1 - rout, 0.55), 1, u)); // kısa eylemde de kalkış ve iniş birkaç kare sürer
    const arg = act.arg, was = [p.armL, p.armR, p.swingL, p.swingR];
    const up = 1 - clamp((p.sit ?? 0) * 1.2); // oturan kişi gülerken, sevinirken ve şaşırınca oturaktan havalanmaz
    p.act = { type: act.type, u, env, t0: act.t0, t1: act.t1 };
    if (arg?.held) p.act.held = true;
    const usual = act.type === 'wave' ? 'L' : 'R', oneArm = NEAR_ARM.has(act.type) && biped && !holding && cam?.shot; // eli doluyken kol değişmez
    if (oneArm) p.act.arm = nearArm(C, n, act, cam.shot, usual);
    const freeArm = act.type === 'wave' && biped && !!holding && (holdKind === 'balloon' || RAISED.has(holdKind)); if (freeArm) p.act.arm = 'R'; // sol eli balon, şemsiye ya da tabela tutan boş (sağ) eliyle sallar: dolu el sallanmaz, eşya yerinde kalır
    const spare = a.spec.kind === 'person' && TO_FACE.has(act.type) && spareLeft(); if (spare) p.act.arm = 'L'; // sağ elinde bardak tutan, esnerken bardağı ağzına, utanınca gözüne götürmez
    const other = (!!oneArm || freeArm || spare) && p.act.arm !== usual && !a.spec.actor, arms0 = other ? [p.armL, p.armR, p.swingL, p.swingR] : null; // kendi oyuncun p.act.arm değerini kendisi okur; insan hem aynalanan kolları hem onu kullanır (person-body.js)
    const near = act.type === 'hug' || act.type === 'give' || act.type === 'take' || act.type === 'pat' || act.at ? approach(C, n, act, p, t) : null;
    if (near && act.type === 'hug' && a.spec.kind === 'person') { p.act.hug = hugOf(C, n, near, p, t, env); const q = heldAt(a, t); if (q && oneHand(C, q)) p.act.hug.spare = { back: leftNear(C, n, near.who, t) }; /* balon, şemsiye, tabela tutan kol sarılmaz: sap iki yüzün arasında kalmasın */ } // insan: kollar karşıdakini sarar
    const cuddled = near?.who && act.type === 'hug' && quadMe && C.actors[near.who].spec.kind === 'person'; // insanın sarıldığı hayvan dört ayak üstünde kalır
    if (act.type === 'pat') patTo(C, n, act, p, t); // okşama: el karşıdakinin başında
    if (near && act.type !== 'hug' && act.type !== 'pat' && a.spec.kind === 'person') reachTo(C, n, act, p, t); // insan: eller eşyada, eller buluşma noktasında
    if (p.weight && !(act.type === 'dance' && (a.spec.kind === 'person' || isToon(a))) /* dans ağırlığı kendi taşır */) p.weight *= 1 - (a.spec.kind !== 'person' || act.type === 'spin' ? 1 : TIMED.has(act.type) ? 0.3 : 0) * env; // insan oynarken iki ayağına dimdik basmaz: ağırlığı bir bacakta kalır
    if (act.cry) { // hayvan sesi: her seste ağız açılır, baş ve gövde sese eşlik eder (anlar derleyicideki seslerle aynı)
      const { each, pulse, count, lead } = act.cry, tau = t - act.t0 - lead, i = clamp(Math.floor(tau / each), 0, count - 1), v = (tau - i * each) / pulse;
      const on = v >= 0 && v <= 1, quad = quadMe;
      if (act.type === 'purr') { p.face.blink = Math.max(p.face.blink, env); p.headTilt += 0.13 * env; p.x += Math.sin(t * 55) * 0.005 * env; p.squash *= 1 + 0.025 * Math.sin(t * 3.2) * env; }
      else if (act.type === 'growl') { p.face.mouth = Math.max(p.face.mouth, env * (0.2 + 0.06 * Math.sin(t * 33))); p.headPitch += 0.16 * env; p.lean += (quad ? 0.2 : 0.1) * env; p.x += Math.sin(t * 61) * 0.007 * env; p.face.lookY = 0.3 * env; }
      else if (act.type === 'meow' || act.type === 'moo' || act.type === 'baa') {
        const o = on ? smoothstep(0, 0.18, v) * (1 - smoothstep(0.7, 1, v)) : 0, big = act.type === 'moo' ? 1.4 : 1;
        p.face.mouth = Math.max(p.face.mouth, o * (act.type === 'baa' ? 0.7 + 0.25 * Math.sin(tau * 69) : 0.9)); p.headPitch -= 0.24 * big * o; p.headTilt += 0.1 * o; p.squash *= 1 + 0.03 * o; p.face.blink = Math.max(p.face.blink, 0.55 * o);
      } else { // kısa, kesik sesler: havlama, homurtu, cik
        const o = on ? bump(v) : 0, big = act.type === 'bark' ? 1 : act.type === 'oink' ? 0.6 : 0.4;
        p.face.mouth = Math.max(p.face.mouth, Math.pow(o, 0.6)); p.headPitch -= 0.3 * big * o; p.y += 0.09 * big * o; p.squash *= 1 + 0.07 * big * o; p.lean -= 0.06 * big * o;
      }
    }
    switch (act.type) {
      case 'eat': { // çiğneme: CHEW hızında, derleyicideki çiğneme sesleriyle aynı anlarda
        if (arg?.cycles) { // insan: kaldır → ağzı aç → ısır (yudumla) → indirirken çiğne
          const N = arg.cycles, q = clamp(u * N, 0, N - 1e-6), i = Math.floor(q), v = q - i, rest = 0.22, r0 = i ? rest : 0, r1 = i < N - 1 ? rest : 0, r = v < 0.5 ? lerp(r0, 1, smoothstep(0, 0.34, v)) : lerp(r1, 1, 1 - smoothstep(0.62, 1, v)), sip = arg.drink ? smoothstep(0.30, 0.44, v) * (1 - smoothstep(0.54, 0.70, v)) : 0;
          p.act.eat = { r, tip: sip * (arg.hot ? 0.55 : 1) };
          if (arg.drink) { if (arg.hot) { const blow = smoothstep(0.10, 0.18, v) * (1 - smoothstep(0.26, 0.32, v)); p.face.mouth = Math.max(p.face.mouth, 0.14 * blow); p.headPitch += 0.06 * blow; } /* sıcak bardak: önce üfler, az eğer */ p.headPitch += (arg.hot ? -0.06 : -0.13) * sip + 0.05 * r; p.face.mouth = Math.max(p.face.mouth, 0.10 * sip); p.face.vis = { w: -0.5, t: 0.2, g: 0 }; p.face.blink = Math.max(p.face.blink, 0.5 * sip); }
          else { const bite = smoothstep(0.20, 0.36, v) * (1 - smoothstep(BITE_AT, 0.50, v)), ch = smoothstep(0.50, 0.56, v) * (1 - smoothstep(0.93, 1, v)); p.face.mouth = Math.max(p.face.mouth, 0.55 * bite, ch * 0.20 * (0.5 - 0.5 * Math.cos((v - BITE_AT) * (len / N) * CHEW * Math.PI * 2))); p.headPitch += 0.10 * r; }
          if (a.spec.kind !== 'person') { const gulp = smoothstep(0.64, 0.70, v) * (1 - smoothstep(0.74, 0.82, v)); p.swingL = p.swingR = -1.15 - 0.95 * r; p.armL = p.armR = lerp(CUP_ARMS.cup, CUP_ARMS.cup - 0.1, r); p.headPitch += -0.10 * sip + 0.08 * gulp; p.squash *= 1 - 0.025 * gulp; break; } // çizgi karakter: eller bardakta, baş biraz geriye, sonra bir yutkunma (bardağın yeri ve yatışı: aşağıda, eşyanın pozunda)
          p.swingL = p.swingR = -1.15 - 0.4 * r; p.armL = p.armR = 0.3 - 0.1 * r; break;
        }
        if (act.at) { const b = smoothstep(act.tw ?? act.t0, act.tc, t) * (1 - smoothstep(act.t1 - (act.tw ? act.tb + 1.2 : 0.8), act.t1 - (act.tw ? act.tb + 0.25 : 0.3), t)); /* baş kesmeden önce kalkar ve hayvan yerine oturur */ p.graze = b; p.grazeY = act.y; p.gnaw = act.pin && act.tw ? { at: act.at, rot: act.pin.rot, half: act.pin.half, top: act.pin.top } : null; /* kemik ön patinin altında tutulur: yeri, yönü ve boyu sahne kurulurken ölçülür */ const c = (t - act.tc + 0.02) * CHEW * Math.PI * 2, o = (0.5 + 0.5 * Math.cos(c)) * b; p.face.mouth = Math.max(p.face.mouth, (arg.lick ? 0.34 : 0.45) * o); p.lick = arg.lick ? o : 0; p.headPitch += 0.04 * o; if (arg.lap) { const k = smoothstep(act.t1 - 0.62, act.t1 - 0.5, t) * (1 - smoothstep(act.t1 - 0.16, act.t1 - 0.04, t)), s2 = k * (0.5 - 0.5 * Math.cos((t - act.t1 + 0.62) * Math.PI * 2 / 0.29)); p.lick = Math.max(p.lick, 0.9 * s2); p.face.mouth = Math.max(p.face.mouth, 0.16 * k); p.headPitch -= 0.05 * k; } /* içtikten sonra baş kalkar, dil iki kez dudakları yalar */ break; }
        const chew = (0.5 - 0.5 * Math.cos((t - act.t0 - 0.35) * CHEW * Math.PI * 2)) * env, quad = quadMe;
        p.face.mouth = Math.max(p.face.mouth, 0.42 * chew); p.headPitch += 0.05 * chew; p.squash *= 1 + 0.015 * chew;
        if (quad) { if (!arg?.held) p.graze = env; }
        else if (arg?.held) { p.swingL = p.swingR = -1.15 - 0.5 * env; p.armL = p.armR = 0.3 - 0.2 * env; p.headPitch += 0.14 * env; }
        else { p.swingL = p.swingR = -1.85 * env; p.armL = p.armR = 0.12 - 0.32 * env; p.headPitch += 0.14 * env; }
        break;
      }
      case 'jump': case 'hop': {
        if (a.spec.kind === 'person') break; // insan: leap()
        // Hazırlık (çök, kollar geriye) → fırla (uzar) → tepe → düş (yine uzar) → in (ezil). Zamanlama seslerle aynı: sıçrama %20, iniş %84.
        const h = (typeof arg === 'number' ? arg : arg?.height) ?? (act.type === 'hop' ? 0.35 : 1.0), big = act.type === 'hop' ? 0.6 : 1;
        const a0 = act.type === 'hop' ? (quadMe && isBeast(a.spec) ? BEAST_LEAP.load : 0.1) : 0.2, v = clamp((u - a0) / (0.84 - a0));
        if (u < a0 && isToon(a)) break; // windUp()
        if (u < a0) { const c = u / a0, q = Math.sin(Math.PI * Math.pow(c, 1.6)); p.squash *= 1 - 0.24 * big * q; p.lean += 0.12 * big * q; p.swingL = p.swingR = 0.75 * big * q; p.headPitch += 0.1 * big * q; p.crouch = q * big; }
        else if (u < 0.84) { { const w = clamp(v * (1 - v) * 4), soft = 0.10; p.y = h * (w < soft ? (w * w) / (2 * soft) : w - soft / 2) / (1 - soft / 2); } /* yerden kopuş ve değiş bir karede olmaz */ p.squash *= 1 + 0.17 * big * Math.pow(Math.abs(v * 2 - 1), 1.5) * smoothstep(0, act.type === 'hop' ? 0.4 : 0.14, v) * (1 - smoothstep(act.type === 'hop' ? 0.72 : 0.9, 1, v)); /* uzama yerden koptuktan sonra gelir, değmeden biter */ p.armL = p.armR = 0.12 + 2.2 * bump(Math.pow(v, 0.85)); p.tuck = bump(v); p.headPitch -= 0.08 * (1 - 2 * v); }
        else if (quadMe) { const w = (u - 0.84) / 0.16; p.squash *= 1 - (act.type === 'hop' ? 0.17 : 0.26) * big * Math.sin(Math.PI * Math.pow(w, 0.8)); p.armL = p.armR = 0.12 + 0.5 * big * bump(w); p.lean += 0.08 * big * bump(w); p.crouch = big * bump(Math.pow(w, 0.55)); } // iki ayaklı çizgi karakterin inişi: landed() (eylem bitince de sürer)
        break;
      }
      case 'wave': p.rotY -= (p.rotY - camTurn(C, a, act)) * env * 0.6 * (1 - F0.pair); p.armL = 0.12 + env * (2.45 + 0.4 * Math.sin(u * Math.PI * 7)); p.headTilt += env * 0.12; break;
      case 'nod': p.headPitch += env * 0.3 * Math.sin(u * Math.PI * 4); break;
      case 'shake': p.headYaw += env * 0.5 * Math.sin(u * Math.PI * 5); break;
      case 'spin': if (a.spec.kind === 'person' || isToon(a)) { twirl(p, u, isToon(a), weightShift(a.own, act.t0, isToon(a)) < 0 ? -1 : 1); break; } p.rotY += Math.PI * 2 * io(u); p.y += 0.25 * bump(u); p.armL = p.armR = 0.12 + 1.3 * env; break;
      case 'cheer': {
        if (a.spec.kind === 'person') {
          // İnsan: kollar 0,35 saniyede açık bir V'ye kalkar (env dört karede kalkıyordu: bilek bir karede boyun üçte biri kadar yol alıyordu);
          // her sıçrayış çökerek başlar, dizler inişi yumuşatır. Oturan sıçramaz, kolları aynı yayla kalkar.
          const len = act.t1 - act.t0, tau = t - act.t0, ae = smoothstep(0, 0.36, tau) * (1 - smoothstep(len - 0.42, len - 0.04, tau)), n = Math.max(1, Math.round((len - 0.3) / 0.8)), Tp = Math.max(0.3, len - 0.42) / n, c = clamp((tau - 0.12) / Math.max(0.3, len - 0.42)) * n % 1, on = tau > 0.12 && tau < len - 0.3 ? up : 0;
          const old = a.spec.age === 'elder', lift = old ? 0 : 0.2 * (0.8 + 0.4 * hash2(a.own, 6.6)) * (mood === 'sad' || mood === 'sleepy' || mood === 'shy' ? 0.6 : 1); if (old) p.toes = Math.max(p.toes ?? 0, 0.55 * on * bump(clamp((c - 0.26) / 0.44))); /* yaşlı yerden kopmaz: dizlerinden yaylanıp parmak ucuna yükselir */
          const v = clamp((c - 0.26) / 0.44), w = clamp((c - 0.70) / 0.30), air = clamp(v * (1 - v) * 4), soft = 0.12;
          p.rotY -= (p.rotY - camTurn(C, a, act)) * env * 0.7 * (1 - F0.pair); p.y += lift * on * (air < soft ? (air * air) / (2 * soft) : air - soft / 2) / (1 - soft / 2);
          p.crouch = Math.max(p.crouch ?? 0, on * (c < 0.26 ? 0.5 * Math.sin(Math.PI * Math.pow(c / 0.26, 1.15)) ** 1.2 : c >= 0.70 ? absorb(w * 0.30 * Tp, 0.85 / (0.44 * Tp), 0.44, 0.13 * Tp, 0.30 * Tp) : 0));
          p.armL = p.armR = 0.12 + ae * (2.02 + 0.07 * Math.sin(tau * 9) - 0.25 * (on ? (c < 0.26 ? Math.sin(Math.PI * c / 0.26) : c >= 0.70 ? Math.sin(Math.PI * w) : 0) : 0)); p.tuck = old ? 0 : 0.3 * on * bump(v);
          break;
        }
        const hop = Math.abs(Math.sin(u * Math.PI * 3));
        p.rotY -= (p.rotY - camTurn(C, a, act)) * env * 0.7 * (1 - F0.pair); p.y += 0.3 * hop * env * up; p.squash *= 1 + 0.08 * hop * env - 0.1 * Math.pow(1 - hop, 6) * env; p.armL = p.armR = 0.12 + env * (2.6 + 0.2 * Math.sin(u * 30)); p.tuck = hop * env * 0.5;
        break;
      }
      case 'surprise':
        p.y += (a.spec.kind === 'person' ? 0.05 : 0.28) * bump(Math.min(1, u * 3)) * up; /* insan irkilince havaya fırlamaz: gövde geri çekilir (person-move.js) */ p.squash *= 1 + 0.16 * bump(Math.min(1, u * 2.2));
        p.armL = p.armR = 0.12 + 1.1 * env; p.lean -= 0.1 * bump(Math.min(1, u * 2.2));
        if (a.spec.kind !== 'person') p.emote = { char: '!', k: spring({ frame: (t - act.t0) * 60, fps: 60, stiffness: 260, damping: 13 }) * (1 - smoothstep(0.8, 1, u)) };
        break;
      case 'emote':
        p.emote = { char: typeof arg === 'string' ? arg : arg?.char ?? '!', k: spring({ frame: (t - act.t0) * 60, fps: 60, stiffness: 260, damping: 13 }) * (1 - smoothstep(0.82, 1, u)) };
        break;
      case 'sad': p.lean += env * 0.22; p.headPitch += env * 0.32; p.armL = p.armR = 0.05; p.squash *= 1 - 0.05 * env; p.face.lookY = env; break;
      case 'throw': {
        // Kurulma: eşya aşağı ve gövdeye çekilir, gövde geriye yaslanıp çöker → fırlatış (bırakma u = 0,375) → kollar ileri-yukarı uzanıp yolunu tamamlar → toparlanır.
        // Kısa kollu, koca kafalı oyuncuda baş üstü kurulma eşyayı yüzün önüne getirir; göğüs hizasından itiş okunur kalır.
        const sw = keys(u, isToon(a) ? [[0, -1.15], [0.25, -0.72], [0.31, -0.93], [0.375, -1.42], [0.43, -1.8], [0.5, -1.95], [0.68, -1.5], [1, 0]] /* bırakışa hızlanarak gelir ve yolunu tamamlar */ : [[0, -1.15], [0.27, -0.72], [0.33, -0.95], [0.375, -1.42], [0.5, -1.95], [0.68, -1.5], [1, 0]]);
        p.swingL = p.swingR = sw; p.armL = p.armR = keys(u, [[0, 0.3], [0.3, 0.26], [0.5, 0.16], [1, 0.12]]);
        p.lean += keys(u, [[0, 0], [0.3, -0.17], [0.55, 0.22], [0.75, 0.12], [1, 0]]); p.squash *= keys(u, [[0, 1], [0.28, 0.93], [0.42, 1.06], [0.62, 0.98], [1, 1]]);
        p.headPitch += keys(u, [[0, 0], [0.3, -0.12], [0.55, 0.1], [1, 0]]);
        break;
      }
      case 'catch': p.swingL = p.swingR = -1.15 * io(u * 2); p.armL = p.armR = 0.3; if (holding && u > 0.5) { const H = holdArms(holdKind, holdMode, quadMe, [0.3, 0.3, -1.15, -1.15, 0, 0, 0]), k = smoothstep(0.5, 1, u); p.armL = lerp(0.3, H[0], k); p.armR = lerp(0.3, H[1], k); p.swingL = lerp(-1.15, H[2], k); p.swingR = lerp(-1.15, H[3], k); } /* yakalanan eşyanın tutuşuna eylem bitmeden geçilir: küçük eşyada (anahtar, mektup) eller eylemin sonunda bir karede göğse sıçrıyordu */ p.squash *= 1 - 0.07 * bump(clamp((u - 0.7) / 0.3)); p.lean -= 0.07 * bump(clamp((u - 0.68) / 0.32)); break;
      case 'point': p.swingR = -1.5 * env; p.armR = 0.12 + 0.15 * env; p.lean += 0.06 * env; break;
      case 'door': doorHand(C, n, act, p, t, holding ? holdKind : null); break; // el kolda kalır: açarken iter ve ardından adım atar, kapatırken eşikten tutup geri çeker
      case 'hug': if (cuddled) { p.headPitch -= 0.12 * env; break; } p.swingL = p.swingR = -1.3 * env; p.armL = p.armR = 0.12 + 0.2 * env; p.lean += 0.10 * env; p.headTilt += 0.18 * env; if (isToon(a) && near?.who && !(p.sit > 0.5)) toonHug(C, n, { ...near, t }, p, env); if (!quadMe && a.spec.kind !== 'person') { const y = wrap(p.rotY + p.headYaw); p.headYaw = clamp(p.headYaw - 0.55 * env * clamp(y, -1.6, 1.6) * (1 - smoothstep(2.1, 2.9, Math.abs(y))) /* sırtı seyirciyeyken baş çevrilmez: açı ±π'de taraf değiştirirken tek karede öbür omza fırlıyordu */, -1.2, 1.2); } break; // yüzü seyirciye de dönük kalır: yanağını dayar
      case 'take': { // alan eşyaya bakar ve uzanır; eşyayı alınca kollar tutma pozuna geçer
        const k = smoothstep(0.08, 0.42, u) * (1 - smoothstep(0.58, 0.98, u)), look = smoothstep(0.02, 0.2, u) * (1 - smoothstep(0.75, 1, u));
        if (!quadMe) for (const s of ['L', 'R']) { p[`swing${s}`] = lerp(p[`swing${s}`] ?? 0, -1.4, k); p[`arm${s}`] = lerp(p[`arm${s}`] ?? 0.12, 0.3, k); }
        p.lean += 0.10 * bump(clamp(u * 1.3)); p.headPitch += 0.2 * look; if (isToon(a) && !(p.sit > 0.5) && act.with && !oneHand(C, act.prop)) toonTake(C, n, act, p, t); if (full) p.face.lookY = clamp(p.face.lookY + 0.5 * look, -1, 1);
        break;
      }
      case 'pick': case 'put': { // çizgi karakter ve hayvan: eğilir, eşya ağza ya da ele kısa bir yayla gelir (insan: reachTo)
        const tc = (act.tc - act.t0) / len, k = smoothstep(0, tc * 0.9, u) * (1 - smoothstep(tc + 0.08, 0.98, u));
        if (a.spec.kind === 'person') { p.headPitch += 0.24 * k; if (full) p.face.lookY = clamp(p.face.lookY + 0.6 * k, -1, 1); }
        else if (quadMe) p.graze = k; else if (isToon(a) && !(p.sit > 0.5)) toonPick(C, n, act, p, t); else { p.lean += 0.5 * k; p.headPitch += 0.2 * k; p.squash *= 1 - 0.12 * k; p.swingL = lerp(p.swingL, -0.85, k); p.swingR = lerp(p.swingR, -0.85, k); }
        break;
      }
      case 'sleep': if (a.spec.kind === 'person') { // yere kıvrılır; oturuyorsa başı göğsüne düşer
        const e = rest.lie, sl = e * rest.sit; p.act.env = e; p.face.blink = Math.max(p.face.blink, smoothstep(0.05, 0.4, e)); p.headPitch += 0.42 * sl + 0.10 * (e - sl) + 0.02 * Math.sin(t * 1.6) * e; p.headYaw *= 1 - 0.8 * e; p.headTilt += 0.16 * sl; p.lean += 0.10 * sl; p.breath = (p.breath ?? 0) * (1 - e) + 1.6 * e * Math.sin(t * 1.6);
        if (a.spec.kind !== 'person') p.emote = { char: 'z', k: smoothstep(0.8, 1, e) * (0.8 + 0.2 * Math.sin(t * 3)) }; break;
      }
        p.face.blink = Math.max(p.face.blink, env); p.headTilt += 0.22 * env; p.headPitch += 0.12 * env; p.squash *= 1 + 0.03 * Math.sin(t * 2) * env; if (a.leg?.quad && a.spec.style === 'real') p.breath = lerp(p.breath ?? 0, 1.5 * Math.sin(t * 1.25 + a.seed * 2), env); /* uyuyan hayvan ağır ve derin solur (beş saniyede bir) */
        if (a.spec.kind !== 'person') p.emote = { char: 'z', k: env * (0.8 + 0.2 * Math.sin(t * 3)) }; break;
      case 'give': if (isToon(a) && !(p.sit > 0.5) && act.with && !oneHand(C, act.prop)) { toonGive(C, n, act, p, t); break; } p.swingL = p.swingR = -1.15 - 0.35 * bump(u); p.armL = p.armR = 0.3; p.lean += 0.12 * bump(u); break;
      case 'bow': p.lean += 0.32 * bump(u); p.headPitch += 0.5 * bump(u); p.armL = p.armR = 0.05; break;
      case 'clap': { // üç çırpış: eller önde buluşur (temas anları derleyicideki seslerle aynı)
        const open = 0.5 + 0.5 * Math.cos(u * Math.PI * 6);
        p.swingL = p.swingR = -1.2 * env; p.armL = p.armR = 0.12 + env * (-0.44 + 0.34 * open); p.squash *= 1 + 0.03 * (1 - open) * env;
        break;
      }
      case 'laugh': {
        const b = Math.abs(Math.sin(u * Math.PI * 7));
        { const hm = a.spec.kind === 'person' ? 1 : 0; /* insan gülerken zıplamaz: gövde sarsılır (person-body: göğüs), baş hafif geri gider. Çizgi karakterin 7 cm'lik zıplaması ve 14° geri yatan başı yakın çekimde ağzı ve çeneyi kareden çıkarıyordu */ p.y += (hm ? 0.012 : 0.07) * b * env * up; p.squash *= 1 + 0.07 * b * env * (0.3 + 0.7 * up); p.headPitch -= (hm ? 0.11 : 0.24) * env; p.lean -= (hm ? 0.04 : 0.07) * env; } p.armL = p.armR = 0.12 + 0.3 * env;
        p.face.blink = Math.max(p.face.blink, env); p.face.mouth = Math.max(p.face.mouth, 0.5 * b * env); p.face.vis = { w: 0.6, t: 0.7, g: 0.2 };
        break;
      }
      case 'think': p.swingR = -2.0 * env; p.armR = 0.12 - 0.3 * env; p.headTilt += 0.17 * env; p.face.lookY = -0.8 * env; p.face.lookX = 0.5 * env; break;
      case 'shrug': { const s = bump(u); p.armL = p.armR = 0.12 + 0.8 * s; p.swingL = p.swingR = -0.55 * s; p.squash *= 1 + 0.05 * s; p.headTilt += 0.2 * s; break; }
      case 'fall': { // devrilir (0–%17), yerde kalır, son çeyrekte doğrulur
        if (a.spec.kind === 'person' || isToon(a)) { topple(p, u, len, arg === 'right' ? -1 : arg === 'back' ? 0 : 1, ownActing(a.own, mood), a.spec.kind === 'person'); break; } // iki ayaklı: toon-act.js
        const k = smoothstep(0, 0.17, u) * (1 - smoothstep(0.74, 1, u)), side = arg === 'right' ? -1 : arg === 'back' ? 0 : 1;
        p.tilt += 1.5 * k * side; if (!side) p.lean -= 1.45 * k; p.armL = p.armR = 0.12 + 1.7 * k; p.squash *= 1 - 0.14 * bump(clamp((u - 0.17) / 0.1));
        p.walk.amount *= 1 - k;
        break;
      }
      case 'shiver': if (!(a.leg?.quad && a.spec.style === 'real')) p.x += Math.sin(t * 46) * 0.018 * env; /* gerçekçi hayvanın patileri yerde kalır: postu ve gövdesi titrer (beast.js) */ p.swingL = p.swingR = -0.95 * env; p.armL = p.armR = 0.12 - 0.42 * env; p.squash *= 1 - 0.04 * env; p.headPitch += 0.1 * env; break;
      case 'facepalm': if (a.spec.kind === 'person' || a.spec.actor) { p.swingR = -2.35 * env; p.armR = 0.12 - 0.34 * env; p.headPitch += 0.3 * env; } else { p.swingR = -1.84 * env; p.armR = 0.12 - 0.42 * env; p.headPitch += 0.2 * env; p.lean += 0.05 * env; } /* baş büyük, kol kısa: yüz ele iner, el başın içinde kalmaz */ p.face.blink = Math.max(p.face.blink, env); break;
      case 'yawn': { // esneme: ağız kocaman açılır, gözler kısılır, baş geriye gider, bir el ağza kalkar; sonunda omuzlar düşer
        const o = keys(u, [[0, 0], [0.34, 1], [0.6, 1], [0.86, 0]]);
        p.face.mouth = Math.max(p.face.mouth, 0.96 * o); p.face.vis = { w: -0.3, t: 0.15, g: 0.5 }; p.face.blink = Math.max(p.face.blink, smoothstep(0.25, 0.8, o));
        p.headPitch -= 0.26 * o; p.squash *= 1 + 0.05 * o - 0.03 * bump(clamp((u - 0.82) / 0.18)); p.lean -= 0.05 * o;
        if (p.face.brow) p.face.brow.raise += 0.5 * o;
        if (biped && !holding) { p.swingR = -2.05 * o; p.armR = 0.12 - 0.3 * o; }
        break;
      }
      case 'stretch': { // gerinme: kollar yukarı, parmak uçlarında yükselir, gövde uzar; bırakınca yaylanır. Dört ayaklılar önünü yere indirir.
        const o = keys(u, [[0, 0], [0.3, 1], [0.66, 1], [0.92, 0]]), hold = smoothstep(0.3, 0.4, u) * (1 - smoothstep(0.6, 0.7, u));
        p.squash *= 1 + 0.07 * o; p.face.blink = Math.max(p.face.blink, smoothstep(0.3, 0.9, o)); p.face.mouth = Math.max(p.face.mouth, 0.2 * o);
        if (quadMe) { p.lean += 0.42 * o; p.headPitch -= 0.3 * o; }
        else { p.lean -= 0.09 * o; p.headPitch -= 0.16 * o; p.toes = o; if (!holding) { p.armL = 0.12 + 2.72 * o + 0.03 * hold * Math.sin(t * 31); p.armR = 0.12 + 2.6 * o - 0.03 * hold * Math.sin(t * 29); } }
        break;
      }
      case 'dance': {
        const b = (t * (bpm ?? 112)) / 60, s = Math.sin(b * Math.PI);
        if (a.spec.kind === 'person' || isToon(a)) { const v = Math.abs(wrap(facing(C, a, n, L, t + 0.16, null).yaw - facing(C, a, n, L, t - 0.08, null).yaw)) / 0.24; groove(p, a, b, smoothstep(0, Math.min(0.75, 0.35 * len), t - act.t0) * (1 - smoothstep(len - Math.min(0.6, 0.3 * len), len, t - act.t0)) * (1 - smoothstep(0.4, 2.2, v)), holding); break; } // dönerken adım adım döner, yerine gelince dansa girer
        p.rotY -= (p.rotY - camTurn(C, a, act)) * env; p.headYaw *= 1 - env;
        p.y += 0.16 * Math.abs(s) * env; p.tilt += 0.16 * s * env; p.rotY += 0.3 * Math.sin(b * Math.PI * 0.5) * env;
        p.armL = 0.12 + env * (1.5 + 1.0 * s); p.armR = 0.12 + env * (1.5 - 1.0 * s);
        p.squash *= 1 + 0.07 * Math.abs(s) * env; p.headTilt += -0.14 * s * env;
        break;
      }
    }
    if (isToon(a) && TOON_ACTS.has(act.type)) toonBody(p, act.type, t - act.t0, len, ownActing(a.own, mood), (other ? usual === 'R' : usual === 'L') ? 1 : -1, up * (1 - (p.sit ?? 0))); // gövde kola katılır: hazırlık, doruk, toparlanma (toon-act.js)
    if (other) { // hareketi öteki kola aktar: oynayan kolun değeri karşıya geçer, kendi yeri eski hâline döner
      const [aL, aR, sL, sR] = arms0;
      if (usual === 'R') { p.armL = p.armR; p.swingL = p.swingR; p.armR = aR; p.swingR = sR; } else { p.armR = p.armL; p.swingR = p.swingL; p.armL = aL; p.swingL = sL; }
      if (act.type === 'think' || act.type === 'wave') p.headTilt -= 2 * env * (act.type === 'think' ? 0.17 : 0.12); // baş da öteki yana eğilir
      if (act.type === 'think') p.face.lookX = -p.face.lookX;
    }
    { // Kollar eyleme önceki duruştan girer, bitince sıradakine döner. Yakalanan eşya elde kaldığı için `catch` geri dönmez.
      const si = t - act.t0, so = act.t1 - t, k = smoothstep(0, Math.min(0.16, len * 0.3), si) * (act.type === 'catch' ? 1 : smoothstep(0, Math.min(0.24, len * 0.35), so));
      if (k < 1) { p.armL = lerp(was[0], p.armL, k); p.armR = lerp(was[1], p.armR, k); p.swingL = lerp(was[2], p.swingL, k); p.swingR = lerp(was[3], p.swingR, k); }
    }
  }
  // Oyunculuk becerisi ("skills": { "acting": … }): jestin genliği, ezilme-uzama ve dururken yaşama payı. Eşya tutan, birine dokunan kollar olduğu yerde kalır.
  if (C.acting && actor && (!C.acting.on || C.acting.on.includes(n))) { const o = C.acting, k = skillLevel(o, t), en = 1 + ((o.energy ?? 1.2) - 1) * k, ex = 1 + ((o.exaggerate ?? 1.3) - 1) * k, li = 1 + ((o.life ?? 1.2) - 1) * k, touch = a.acts.reduce((m, x) => (TOUCHING.has(x.type) ? Math.max(m, smoothstep(x.t0 - 0.35, x.t0, t) * (1 - smoothstep(x.t1, x.t1 + 0.35, t))) : m), 0) /* dokunan eylemin çevresinde pay yumuşakça sıfırlanır: el sıçramaz */, ea = biped ? 1 + (en - 1) * (1 - touch) : 1;
    if (ea !== 1) for (const S of ['L', 'R']) { const q = 1 + (ea - 1) * (1 - clamp(Math.max(p.armLock ?? 0, p[`armLock${S}`] ?? 0))); p[`arm${S}`] = 0.12 + (p[`arm${S}`] - 0.12) * q; p[`swing${S}`] *= q; }
    p.squash = clamp(1 + (p.squash - 1) * ex, 0.55, 1.5); if (biped) p.lean *= 1 + (ex - 1) * 0.6 * (1 - touch); p.headTilt *= 1 + (en - 1) * 0.8; if (p.breath != null) p.breath *= li; if (p.weight != null) p.weight = clamp(p.weight * li, -1.6, 1.6); if (p.face.brow) p.face.brow.raise *= en; }
  if (a.spec.kind === 'person') for (const x of a.acts) if (t >= x.t1 && t < x.t1 + AFTER_T && TIMED.has(x.type) && !(p.after?.t1 > x.t1)) { // biten hareketin kolu bir süre daha iner, sıradaki hareket oradan başlar (person-body.js)
    const usual = x.type === 'wave' ? 'L' : 'R'; p.after = { type: x.type, u: 1, env: 0, t0: x.t0, t1: x.t1, ...(NEAR_ARM.has(x.type) && !holding && cam?.shot ? { arm: nearArm(C, n, x, cam.shot, usual) } : TO_FACE.has(x.type) && spareLeft() && { arm: 'L' }) };
  }
  if (full && a.spec.kind === 'person') p.mind = personMind(a, t, moodAt, p, C.names.flatMap((m) => (C.actors[m].lines ?? []).map((l) => [l.start, l.end]))); // insan: yüz, duruş ve eller (person-act.js)
  return p;
}

/**
 * Sarılan ve eşya alıp veren iki oyuncu birbirine sokulur: aradaki uzaklık değme uzaklığından büyükse ikisi de yarısını yürür, eylem bitince yerine döner.
 * p'nin yerini ve (sokulurken) adımlarını yazar. Döner: { who: karşıdaki, d: o andaki uzaklık }. Saf.
 */
function approach(C, n, act, p, t) {
  const S = closing(C, n, act, t); if (!S || !S.need) return S && { who: S.who, d: S.d };
  const { who, d, need, k, dx, dz, mine, sum } = S, a = C.actors[n];
  p.x += (dx / d) * need * k * mine; p.z += (dz / d) * need * k * mine;
  if (mine && !p.sit) { // iki küçük adım: basan ayak kaymaz, dönüşte geri geri gider
    const Q = a.leg?.quad ? QUAD_GAITS.walk : { duty: 0.6 }, w = 4 * k * (1 - k) * clamp(0.36 + 0.9 * Math.abs(need), 0, 0.9); // kısa adımda ayak az kalkar
    if (w > p.walk.amount) Object.assign(p.walk, { phase: Math.PI * 2 * k * strides(need), amount: w, soft: 1, run: false, gait: 'walk', quadGait: 'walk', duty: Q.duty, F: (Math.abs(need) * Q.duty) / 2 / strides(need) / (a.spec.scale ?? 1), dir: Math.atan2(dx * Math.sign(need), dz * Math.sign(need)), bank: 0, ...(a.leg?.quad && { plan: { from: 0, turns: Math.PI * 2 * strides(need) } }), ...(hasFeet(a) && { feet: { ...stepFeet(need / (a.spec.scale ?? 1), k, (t - S.seg[0]) / (S.seg[1] - S.seg[0]) / (S.who ? 1 : 0.66), !S.who, stridesOf(a, need, S.seg), footH(C, n)), seg: S.seg } }) });
  }
  return { who, d: d - need * k * sum };
}
const strides = (need) => (Math.abs(need) > 0.75 ? 2 : 1); // uzun sokulmada dört adım
/** Sokulma adımlarını açık ayak planıyla (stepFeet) atanlar: insan ve iki ayaklı çizgi karakter. Ötekilerin (iskeletli model) ayakları kliptedir. */
const hasFeet = (a) => a.spec.kind === 'person' || isToon(a);
/** Kişinin adım çifti sayısı: kısa bacaklı çizgi karakter aynı yolu daha çok adımda alır; süre yetmiyorsa (adım 0,17 sn'den kısa) adımlarını uzatır. */
const stridesOf = (a, need, seg) => (isToon(a) ? Math.max(1, Math.min(3, Math.floor(Math.abs(seg[1] - seg[0]) / 0.34), Math.ceil(Math.abs(need) / (1.5 * (a.leg?.len ?? 0.5) * (a.spec.scale ?? 1)) - 0.15))) : strides(need));
/** stepFeet'in boyu: ayağın kalkışı bununla ölçülür (karakter birimi). */
const footH = (C, n) => { const a = C.actors[n]; return isToon(a) ? 1.9 : tall(C, n) / (a.spec.scale ?? 1); };
/**
 * Duran kişinin sokulma adımı, ayak ayak: öndeki ayak kalkar, `N / n` ileri basar; gövde iki ayağın arasından geçer; arkadaki ayak kalkıp yanına gelir.
 * k: gövdenin yoldaki payı (0–1; geri çekilirken 1'den 0'a aynı yolu tersine gider), q: sürenin payı (aynı yönde). Adımlar yol ile sürenin ortasına göre dizilir: yalnız yola bölünce ayak dört karede fırlar, yalnız süreye bölünce öne düşen ayak gövdeden uzak kalır ve gövde çömelir. first: yerden eşya alan önce adımını bitirir, sonra çömelir (kalkarken tersine): çömelmişken geride kalan bacağın dizi yere dönüp fırlıyordu. Yerdeki ayak dünyada kıpırdamaz: gövdeye göre yeri, gövdenin aldığı yol kadar geride kalır.
 * Döner: { L, R }: { d: gövdeye göre öne uzaklık, h: tabanın yüksekliği, rho: topuğun kalkışı, stance } (bkz. motion.js → legPose). Saf.
 */
function stepFeet(N, k, q, first, n, H) {
  const u = lerp(clamp(q), clamp(k), first ? 0 : 0.5) * n, i = Math.min(n - 1, Math.floor(u)), f = u - i, one = (a, b) => { const s = clamp((f - a) / (b - a)), e = s * s * (3 - 2 * s), sw = s > 0 && s < 1; return { e: (i + e) / n, d: (N / n) * (i + e) - N * clamp(k), h: sw ? Math.min(0.036 * H, 0.012 * H + 0.09 * Math.abs(N / n)) * Math.sin(Math.PI * s) ** 1.3 : 0, rho: sw ? 0.22 * Math.sin(Math.PI * s) * (1 - s) * Math.sign(N || 1) : 0, stance: !sw }; };
  return { L: one(0.03, 0.50), R: one(0.48, 0.97) };
}
/** Elin rahat durduğu yer: uzaklık ve yerden yükseklik. */
function comfort(C, n, t) {
  const a = C.actors[n], s = a.spec.scale ?? 1, H = tall(C, n); if (a.spec.kind === 'person') { const low = spot(C, n, t).low ?? 0, sat = seated(a.spec) || resting(a, t).sit > 0.5; return { r: reachOf(C, n, t), y: 0.56 * H - low * 0.8, top: 0.76 * H - low, floor: sat ? 0.50 * H - low : 0.3 * H }; }
  return a.shape ? { r: reachOf(C, n, t), y: 0.64 * (C.heights?.[n] ?? 1), top: 9, floor: 0, mouth: true } : { r: reachOf(C, n, t), y: 0.92 * s, top: 9, floor: 0 };
}
/** Eşyanın el değiştirdiği, alındığı ya da konduğu nokta (yerel, zemin dahil): veren ile alan aynı noktayı hesaplar. Saf. */
function contactOf(C, n, act) {
  const g = (x, z) => C.ground?.(x, z) ?? 0, tc = act.tc;
  if (act.at) return { x: act.at[0], z: act.at[1], y: g(...act.at) + (C.restAt?.(...act.at) ?? 0) + (C.grips?.[act.prop] ?? 0.1), down: true };
  const S = closing(C, n, act, tc), o = act.with, L = bodyAt(C.actors[n], tc), q = bodyAt(C.actors[o], tc), go = S?.need ? S.need * S.k / S.d : 0, dx = q.x - L.x, dz = q.z - L.z, m = S?.mine ?? 0, A = { x: L.x + dx * go * m, z: L.z + dz * go * m }, B = { x: q.x - dx * go * ((S?.sum ?? 0) - m), z: q.z - dz * go * ((S?.sum ?? 0) - m) };
  const a = comfort(C, n, tc), b = comfort(C, o, tc), f = a.r / (a.r + b.r), y = b.mouth ? b.y : a.mouth ? a.y : clamp((a.y + b.y) / 2, Math.max(a.floor, b.floor), Math.max(a.floor, b.floor, Math.min(a.top, b.top)));
  // Masada oturan, tablanın altına uzanamaz: eller tablanın üstünde buluşur (veren eşyayı o yüksekliğe kaldırır). Buluşma noktası bir masanın üstüne
  // denk geliyorsa da öyle: eşya masanın içinden geçmez, alan masanın altına eğilmez.
  const x = lerp(A.x, B.x, f), z = lerp(A.z, B.z, f), grip = (C.grips?.[act.prop] ?? 0.1) + 0.05; let top = C.restAt?.(x, z) ?? 0; if (top < 0.2) top = 0;
  for (const m of [n, o]) { const e = C.actors[m]; if (e.spec.kind !== 'person' || !e.seatDims) continue; const R = resting(e, tc), d = R.seat && R.sit > 0.5 ? deskOf(C, R.seat, e.seatDims.H) : null; if (d) top = Math.max(top, d.y); }
  const yy = y + (g(A.x, A.z) + g(B.x, B.z)) / 2;
  return { x, z, y: top ? Math.max(yy, g(x, z) + top + grip) : yy };
}
/**
 * Okşanan yer ve okşayanın duracağı yer. q: okşananın yeri [x, z], yaw: yönü, from: okşayanın yeri, ha/hb: boyları, top: kurulumda ölçülen baş tepesi
 * (gerçekçi hayvan; { f: öne, s: sola, u: yukarı }). Hayvanda başın tepesi (el enseye doğru sıvazlar), kısa boylu insanda ve çizgi karakterde başın tepesi
 * (saçı karıştırır), kendi boyuna yakın insanda yakın omuz (hafifçe vurur). Döner: { x, z, y: zeminden yükseklik, ax, az: sıvazlama yönü, run: sıvazlama boyu,
 * kind: 'stroke' | 'ruffle' | 'tap', sx, sz: duruş yeri, want: elin gövdeden yatay uzaklığı }. Saf; derlemede de pozda da aynı hesap.
 */
/** İki ayaklı çizgi karakter mi (kolu kısa, dirseksiz; gövdesi ayaktan ve kalçadan eğilir)? */
const isToon = (a) => !a.isProp && !a.shape && a.spec.kind !== 'person' && CHARACTER_KINDS.includes(a.spec.kind ?? 'robot') && !QUAD_KINDS.includes(a.spec.kind);
/** Çizgi karakterin kolu (dünya birimi, ölçek dahil): omzun yeri (sx yana, sy yukarı, sz öne), kalça ekseninin yüksekliği (hy), omuzdan el ortasına boy (L), elin yarıçapı (r). Kurulumda ölçülür (armGeo); ölçülmeden önce türün ölçüleri. */
function toonArm(a) { const sc = a.spec.scale ?? 1, k = a.spec.kind ?? 'robot', blob = k === 'blob'; return a.armGeo ?? { sx: (blob ? 0.41 : k === 'kid' ? 0.377 : k === 'bird' ? 0.37 : k === 'robot' ? 0.5 : 0.456) * sc, sy: (blob ? 0.813 : k === 'kid' ? 1.243 : k === 'bird' ? 0.952 : k === 'robot' ? 1.216 : 1.144) * sc, sz: 0, hy: (blob ? 0.42 : k === 'kid' ? 0.64 : k === 'bird' ? 0.46 : 0.5) * sc, L: (blob ? 0.58 : k === 'bird' ? 0.37 : k === 'kid' ? 0.51 : 0.47) * sc, r: (k === 'bird' ? 0.05 : 0.135) * sc }; }
/** th kadar öne eğilen çizgi karakterin omzu (gövde uzayı): eğimin ilk payı ayaktan (tf: ayak yere gömülmesin diye küçük), kalanı kalçadan. */
/** Çizgi karakterin başının yarı eni (dünya birimi): damlanın gövdesi başıdır, robotun başı köşeli bir kutudur. */
export const toonHead = (a) => a.headR ?? (a.spec.kind === 'blob' ? 0.64 : a.spec.kind === 'robot' ? 0.66 : 0.52) * (a.spec.scale ?? 1);
function toonShoulder(G, th, sat = 0) { const tf = clamp(th, -0.12, 0.14) * (1 - sat) /* oturan yalnız kalçadan eğilir */, dy = G.sy - G.hy; return { tf, y: G.hy * Math.cos(tf) + dy * Math.cos(th) - G.sz * Math.sin(th), z: G.hy * Math.sin(tf) + dy * Math.sin(th) + G.sz * Math.cos(th) }; }
function patPlace(a, b, q, yaw, from, ha, hb, top, low = 0, was = null) { /* was: derlemede seçilen yan (yürüyüş oraya varmıştır): kesin ölçülerle eşik bir kıl payı öte yana düşünce okşayan, ayının burnunun içinden öbür yanına geçiyordu */ // low: oturan çizgi karakterin omzunun indiği pay (yerinden kalkmaz: eli, oturduğu yerden yetiştiği yere değer)
  const fx = Math.sin(yaw), fz = Math.cos(yaw), S = b.shape, want = a.spec.kind === 'person' ? 0.205 * ha : 0.62 * (a.spec.scale ?? 1);
  let x = q[0], z = q[1], y, kind, run = 0, ax = -fx, az = -fz, nrm = [0, 1, 0], lat = 0, psi = 0, side = false, armH = 0.3; const tn = isToon(a), tb = tn && isToon(b) ? toonArm(b) : null; // nrm: değilen yüzeyin dışa bakan yönü (çizgi karakterin top eli o yönde yüzeyin üstünde durur)
  if (S) { const f = top?.f ?? S.head, sd = top?.s ?? 0; x += fx * f + fz * sd; z += fz * f - fx * sd; y = top?.u ?? hb * 0.96; kind = 'stroke'; run = Math.min(S.head * 0.5, 0.15 * ha); }
  else if (a.spec.kind !== 'person' && hb > 0.62 * ha) { const sd = (from[0] - q[0]) * fz - (from[1] - q[1]) * fx >= 0 ? 1 : -1, w = tb ? tb.sx + 0.02 * (b.spec.scale ?? 1) : (b.spec.kind === 'person' ? 0.094 : 0.17) * hb; x += fz * sd * w; z -= fx * sd * w; y = tb ? tb.sy - 0.08 * (b.spec.scale ?? 1) : (b.spec.kind === 'person' ? 0.806 : 0.50) * hb; kind = 'tap'; } // çizgi karakterin kolu kısadır: boyuna yakın olanın başına yetişmez, omzuna (gövdesinin yanına) vurur
  else if (b.spec.kind === 'person' && hb > 0.78 * ha) { const sd = (from[0] - q[0]) * fz - (from[1] - q[1]) * fx >= 0 ? 1 : -1; x += fz * sd * 0.094 * hb; z -= fx * sd * 0.094 * hb; y = 0.806 * hb; kind = 'tap'; }
  else { y = hb * (b.spec.kind === 'person' ? 0.985 : 1); kind = 'ruffle'; run = 0.018 * ha; ax = fz; az = -fx; }
  if (!S && top?.drop != null) { y -= top.drop; x += fx * top.df + fz * top.ds; z += fz * top.df - fx * top.ds; } // oturan ya da yatan: baş o anda neredeyse orada
  let ux = from[0] - x, uz = from[1] - z; const d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d;
  const camSide = (sd, A) => (a.spec.kind === 'person' && 2 * Math.abs(fx) * A > 0.3 ? (fx > 0 ? 1 : -1) : sd); // insan, hayvanın başının iki yanından kameradan uzak olanda durur (kamera +z'den bakar): okşayan el ve hayvan gövdesinin ardında kalmaz. Hayvan kameraya ya da arkaya bakıyorsa iki yan eşittir: geldiği yan
  const big = was ? !!was[2] : !!S && a.spec.kind === 'person' && y > 0.66 * ha, front = (l, f) => (big ? [l + (0.62 - l) * clamp(1.6 * Math.abs(fx)), f + (0.785 - f) * clamp(1.6 * Math.abs(fx))] : [l, f]); // başı göğsü hizasında olan iri hayvan (inek, geyik) yandan görünüyorsa insan başının ardında değil burnunun önünde, çaprazda durur: seyirci iki yüzü de görür
  let way = [0, 1]; if (S && (was ? was[0] === 1 : ux * fx + uz * fz < -0.15)) { const sd = was ? was[1] : camSide(ux * fz - uz * fx >= 0 ? 1 : -1, 0.94), v = front(0.94, 0.34); way = [1, sd, big]; ux = fz * sd * v[0] + fx * v[1]; uz = -fx * sd * v[0] + fz * v[1]; } // hayvanın arkasından gelen gövdesinin içinde durmaz: başının yanına geçer
  const h0 = [x, z], y0 = y; // başın ortası ve tepesi (el yanağa kaymadan önce)
  if (S && !way[0] && (was ? was[0] === 2 : ux * fx + uz * fz > 0.5)) { const sd = was ? was[1] : camSide(ux * fz - uz * fx >= 0 ? 1 : -1, 0.87), v = front(0.87, 0.5); way = [2, sd, big]; ux = fz * sd * v[0] + fx * v[1]; uz = -fx * sd * v[0] + fz * v[1]; } // okşayan hayvanın başının yanında durur: karşısından gelen burnunun içine girmez (insanın dizleri de)
  if (tn && tb && kind === 'tap') { const r = 0.01 * (b.spec.scale ?? 1); x += ux * r; z += uz * r; nrm = [ux, 0, uz]; } // boydaşının üst koluna, kendine bakan yüzünden vurur
  let far = want, azA = 0.4, tight = 0; if (tn) { // çizgi karakter: gövdesi ve iri başı karşıdakinin gövdesine, başına girmeyecek kadar uzakta durur; oraya kolunu açarak (azA: kolun içe/dışa açısı), yetmezse eğilerek uzanır. Hedef sağ omzunun önündedir (bkz. patTo)
    const G = toonArm(a), sc = a.spec.scale ?? 1, scb = b.spec.scale ?? 1, ga = girth(a), ra = toonHead(a), rb = b.spec.kind === 'person' ? 0.075 * hb : toonHead(b), level = hb > 0.62 * ha, hr = S ? S.headR ?? 0.2 * hb : 0;
    const seg = (cx, cz) => { const t0 = clamp((cx - q[0]) * fx + (cz - q[1]) * fz, -(S.tail ?? 0.5), S.head ?? 0.4); return Math.hypot(cx - q[0] - fx * t0, cz - q[1] - fz * t0); };
    // Hayvanın başında değilen yer: tepeden (ps = 0) yanağa (ps = 1,5) doğru; kol tepeye yetmiyorsa ya da gövde oraya sığmıyorsa el aşağı, yana iner.
    const ps0 = S ? clamp(Math.acos(clamp((toonShoulder(G, 0.3).y + 0.62 * G.L * Math.cos(0.4) - 0.012 * ha - (y0 - hr)) / (hr + 0.9 * G.r), -1, 1)), top ? 0 : 0.75, 1.5) : 0;
    let best = null, score = -9, dS = Math.hypot(from[0] - h0[0], from[1] - h0[1]);
    // Yön: okşayan geldiği yönde durur; boydaşının başı araya sığmıyorsa onun yanına (omuz hizasına) geçer: yandan uzanan kol iki başı en çok ayırır.
    const tr = tb && kind === 'tap' ? 0.01 * scb : 0 /* el, kola hafifçe bastırır */, sdT = (from[0] - q[0]) * fz - (from[1] - q[1]) * fx >= 0 ? 1 : -1, mid = ((v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l]; })([ux + fz * sdT, uz - fx * sdT]), dirs = tr ? [[ux, uz], mid, [fz * sdT, -fx * sdT]] : [[ux, uz]]; let pk = null;
    pick: for (const [vx, vz] of dirs) for (const ps of S ? (low ? [ps0, 0.3, 0.6, 0.9, 1.1, 1.3, 1.5] : [ps0, 1.0, 1.25, 1.5]).filter((v, i) => !i || low || v > ps0 + 0.05) : [0]) {
      const tx = S && ps > 0.02 ? h0[0] + vx * hr * Math.sin(ps) : x + (vx - ux) * tr, tz = S && ps > 0.02 ? h0[1] + vz * hr * Math.sin(ps) : z + (vz - uz) * tr, ty = S && ps > 0.02 ? y0 - hr * (1 - Math.cos(ps)) : y, nr = S && ps > 0.02 ? [vx * Math.sin(ps), Math.cos(ps), vz * Math.sin(ps)] : tr ? [vx, 0, vz] : nrm;
      const yT = ty + 0.012 * ha + 0.9 * G.r * nr[1], pad = 0.9 * G.r * Math.hypot(nr[0], nr[2]);
      if (low) { const hx = tx + 0.9 * G.r * nr[0], hz = tz + 0.9 * G.r * nr[2], dy = yT - (G.sy - low.drop), dist = low.sh ? Math.min(...low.sh.map((o) => Math.hypot(hx - o[0], hz - o[1], dy))) : Math.hypot(Math.max(0, dS - hr * Math.sin(ps) - pad), dy), sv = dist > G.L + 0.03 * sc ? (G.L + 0.03 * sc - dist) * (dist > G.L + 0.16 * sc ? 1 : 0.2) : dist < G.L - 0.02 * sc ? dist - G.L + 0.02 * sc : 0; /* dirseksiz kol: hedef omuzdan kol boyu kadar uzakta olmalı (kalçadan eğilmek 0,16 kazandırır ama iri başı öne götürür: eğilmeden yetişilen yer yeğlenir); yakın olan da uzak olan kadar kötüdür */ if (sv > score) { score = sv; best = 0.6 * sc; pk = [tx, tz, ty, nr, ps, vx, vz]; } if (sv >= 0) break pick; continue; }
      const fits = (Dc) => { const cx = tx + vx * Dc, cz = tz + vz * Dc; return S ? Math.hypot(cx - h0[0], cz - h0[1]) >= (y0 > 0.4 * ha ? (hr + ra) * 1.2 : hr + ga + 0.03 * sc) && seg(cx, cz) >= ga + (S.bodyR ?? 0.25) + 0.03 * sc : Math.hypot(cx - q[0], cz - q[1]) >= Math.max(0.74 * (ga + girth(b)), level ? Math.sqrt(Math.max(0, ((ra + rb) * 1.14) ** 2 - (0.7 * (ha - hb)) ** 2)) /* boyları farklıysa başlar ayrı yüksekliktedir: yatayda o kadar az açıklık yeter */ : 0); };
      let need = 0.15; while (need < 2.4 && !fits(need)) need += 0.03;
      for (const az of [0.4, 0.2, 0, -0.25, -0.5, -0.8, -1.1, -1.35]) { const Lh = G.L * Math.cos(az), lt = Math.max(0, G.sx - G.L * Math.sin(az));
        for (let th = kind === 'tap' ? 0 : 0.1; th <= 0.501; th += 0.02) { /* en çok 0.5: sıvazlarken elin gezdiği yere de yetişsin diye pay kalır (bkz. patTo: 0.66) */ const R = toonShoulder(G, th), dy = R.y - yT; if (Math.abs(dy) >= Lh) continue; const D = R.z + Math.sqrt(Lh * Lh - dy * dy) + pad, Dc = Math.hypot(lt, D), sv = Dc - need - (level || S ? 0.8 * G.sy * Math.sin(th) * (D / Dc) : 0) /* eğilen karakterin başı öne gider */, ok = sv >= 0;
          if (ok || (sv > score && th < 0.35)) { best = D; score = sv; lat = lt; azA = az; armH = D - R.z - pad; pk = [tx, tz, ty, nr, ps, vx, vz]; } if (ok) break pick; } }
    }
    tight = low ? Math.max(0, (hr + ra) * 1.2 + 0.15 * sc - dS) /* oturan yerinden kalkamaz: hayvanın başı yakınsa başını öteye yatırır */ : Math.max(0, -score);
    if (pk) { x = pk[0]; z = pk[1]; y = pk[2]; nrm = pk[3]; psi = pk[4]; side = !!S && psi > 0.02; ux = pk[5]; uz = pk[6]; }
    if (side) { kind = 'ruffle'; run = Math.min(0.03 * ha, 0.12 * G.L); }
    far = best ?? 0.6 * sc; if (best == null) lat = Math.max(0, G.sx - G.L * Math.sin(0.4));
  } else if (a.spec.kind !== 'person') { const sc = a.spec.scale ?? 1, blob = a.spec.kind === 'blob', dy = (blob ? 0.69 : 1.084) * sc - y, L = (blob ? 0.657 : 0.745) * sc; far = Math.sqrt(Math.max(0.2 * L * L, L * L - dy * dy)); if (S) far = Math.max(far, girth(a) + 0.12 * sc); } /* çizgi karakter: kolunun yettiği uzaklıkta durur (omuzdan ele: bkz. patTo) */ if (S && a.spec.kind === 'person' && y < 0.30 * ha) far = 0.255 * ha; /* tek dizinin üstüne inen: öne basan ayağı hayvanın göğsüne girmesin */ if (S && a.spec.kind === 'person' && y < 0.16 * ha) { const hx = x - q[0], hz = z - q[1], hl = Math.hypot(hx, hz) || 1; ux += 1.2 * hx / hl; uz += 1.2 * hz / hl; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; far = 0.30 * ha; } // yerde yatan hayvan: diz çöken, gövdenin üstüne değil başın ötesine yerleşir
  const eye = S && a.spec.kind === 'person' && (was ? !!was[3] : y > 0.80 * ha); way[2] = big; way[3] = eye;
  if (eye) { // hayvanın başı kendi boyunda (yeni yürüyen ve iri köpek): kol tepeye ancak kendi yüzünün önünden geçerek uzanır. El, başın altından boynun yanını okşar; gövde burnun yanında, çaprazdadır
    const hr = S.headR ?? 0.2 * hb, sd = way[0] ? way[1] : ux * fz - uz * fx >= 0 ? 1 : -1, lx = fz * sd, lz = -fx * sd; x = h0[0] + lx * 0.72 * hr - fx * 0.55 * hr; z = h0[1] + lz * 0.72 * hr - fz * 0.55 * hr; y = Math.min(0.64 * ha, y0 - 1.25 * hr); nrm = [lx, 0, lz]; kind = 'ruffle'; side = true; psi = 1.5; run = 0.025 * ha; ax = fx; az = fz;
    const m = clamp(1.6 * Math.abs(fx)), ul = 0.96 - 0.41 * m, uf = 0.28 + 0.555 * m /* kameraya bakan hayvanın önüne değil yanına: çocuk kameraya arkasını dönmez */; ux = lx * ul + fx * uf; uz = lz * ul + fz * uf; far = 0.24 * ha;
  }
  if (S && a.spec.kind === 'person' && y >= 0.30 * ha) { // ayakta okşayan: gövdesi hayvanın gövdesine, başına ve kendisine dönen burnuna değmeyecek kadar uzakta durur; kolunun (ve az eğilmenin) yettiğinden öteye gitmez
    const me = 0.10 * ha, hr = Math.max(S.headR ?? 0.2 * hb, 0.85 * (S.nose - S.head)), dy = 0.80 * ha - y, most = Math.sqrt(Math.max(0.02, (0.33 * ha) ** 2 - dy * dy)) + 0.10 * ha, faceOff = (cx, cz) => { const k = clamp((cx - h0[0]) * fx + (cz - h0[1]) * fz, 0, 0.7 * (S.nose - S.head)); return Math.hypot(cx - h0[0] - fx * k, cz - h0[1] - fz * k); } /* iki yüz aynı yükseklikte: burun yüzün içine girmez */, clear = (D) => { const cx = x + ux * D, cz = z + uz * D, al = clamp((cx - q[0]) * fx + (cz - q[1]) * fz, -(S.tail ?? 0.5), S.head); return (eye ? faceOff(cx, cz) >= 0.17 * ha + 0.45 * (S.headR ?? 0.2 * hb) : Math.hypot(cx - h0[0], cz - h0[1]) - hr - me - 0.02 * ha >= 0) && Math.hypot(cx - q[0] - fx * al, cz - q[1] - fz * al) >= S.bodyR + me + 0.02 * ha; };
    while (far < most && !clear(far)) far += 0.01;
  }
  const phi = Math.atan2(-ux, -uz) + Math.atan2(lat, far), wx = Math.sin(phi), wz = Math.cos(phi); // gövdenin baktığı yön: hedef, sağ omzun önünde (lat kadar sağda) kalır
  if (side && tn) { const g = phi + Math.atan2(toonArm(a).L * Math.sin(azA), Math.max(0.05, armH)); ax = Math.cos(g); az = -Math.sin(g); } // el, omzun çevresindeki yayda sağa sola gider: kol boyu değişmez, gövde her sıvazlamada öne arkaya sallanmaz
  let sx = x - wx * far + wz * lat, sz = z - wz * far - wx * lat; const min = S ? 0 : 0.74 * (girth(a) + girth(b)), k = Math.hypot(sx - q[0], sz - q[1]);
  if (k < min && k > 1e-3) { sx = q[0] + ((sx - q[0]) / k) * min; sz = q[1] + ((sz - q[1]) / k) * min; } // iki gövde iç içe girmez
  return { x, z, y, ax, az, run, kind, sx, sz, want, way, side, psi, tight, phi: tn ? phi : null, n: nrm, fx: lat ? sx + wx * 3 : x, fz: lat ? sz + wz * 3 : z };
}
let PAT_SELF = 0; const TILT_AWAY = -1 /* baş, uzanan sağ kolun tersine yatar */; let PAT_DEPTH = 0; // okşananın pozu okşayanınkini sormaz (karşılıklı okşamada sonsuz döngü olmasın)
/** Okşanan yerin t anındaki ölçüleri (bkz. patPlace): okşananın o andaki yeri ve yönüyle. Saf. */
function patSpot(C, n, act, t) {
  const a = C.actors[n], b = C.actors[act.with], q = bodyAt(b, t), mv = a.moves.filter((m) => m.pal === act.with && m.t1 <= act.t0 + 0.2 && m.t1 > act.t0 - 0.6).at(-1), from = mv ? { x: mv.from[0], z: mv.from[1] } /* yaklaşma yürüyüşü varsa geldiği yer: durulacak yan ve yön derlemedekiyle aynı çıkar (yoksa vardığı yerden yeniden seçer, gövde iki kez döner) */ : bodyAt(a, act.t0); let yaw = 0;
  if (!PAT_DEPTH) { PAT_DEPTH++; try { yaw = poseBase(C, act.with, t, undefined, undefined, true).rotY ?? 0; } finally { PAT_DEPTH--; } }
  let low = 0; if (isToon(a) && resting(a, act.tc).sit > 0.5) { // oturan çizgi karakter: omuzlarının o andaki yeri (kendi pozundan), eli oradan yetiştiği yere değer
    low = { drop: (a.leg?.sit ?? 0.3) * (a.spec.scale ?? 1), sh: null };
    if (!PAT_SELF) { PAT_SELF++; try { const ps = poseBase(C, n, act.tc, undefined, undefined, true), G = toonArm(a), c = Math.cos(ps.rotY), k = Math.sin(ps.rotY); low.sh = [-1, 1].map((sd) => [ps.x + sd * G.sx * c, ps.z - sd * G.sx * k]); } finally { PAT_SELF--; } }
  }
  return patPlace(a, b, [q.x, q.z], yaw, [from.x, from.z], tall(C, n), C.heights?.[act.with] ?? 2 * (b.spec.scale ?? 1), act.top, low, mv?.way);
}
/**
 * Okşama: el karşıdakinin başına (omzuna) yukarıdan iner (act.tc), act.n kez sıvazlar ya da vurur, kalkar (act.tl). İnsan: elin gövde uzayındaki yeri
 * p.act.pat = { p, k } (person-body.js → solve), gövde alçak yere eğilir ya da çömelir (reachTo ile aynı ölçü). Çizgi karakter: kol öne iner. p'yi yazar. Saf.
 */
function patTo(C, n, act, p, t) {
  const me = n, a = C.actors[n], s = a.spec.scale ?? 1, H = tall(C, n) / s, W = patSpot(C, n, act, t), tau = t - act.t0, tc = act.tc - act.t0, tl = act.tl - act.t0, len = act.t1 - act.t0;
  const up = isToon(a) ? 0.65 : 0.3 /* çizgi karakter elini çekerken yükselen hedefe bir karede eğilmez */, e = smoothstep(0, tc, tau) * (1 - smoothstep(tl + 0.05, len - 0.05, tau)), q = clamp((tau - tc) / (tl - tc)), f = q >= 1 ? 0 : (q * act.n) % 1, on = f < 0.6, sl = on ? smoothstep(0, 0.6, f) : 1 - smoothstep(0.6, 1, f);
  // stroke: el tüyün üstünde enseye kayar, kalkıp başa döner · ruffle: saçın üstünde sağa sola · tap: iki vuruş arasında kalkar
  const off = W.kind === 'stroke' ? W.run * sl : W.kind === 'ruffle' ? W.run * Math.sin(Math.PI * 2 * q * act.n) : 0, lift = (W.kind === 'tap' ? 0.026 * Math.sin(Math.PI * f) ** 2 : W.kind === 'stroke' && !on ? 0.020 * Math.sin((Math.PI * (f - 0.6)) / 0.4) : 0) * H * s;
  let wx = W.x + W.ax * off, wz = W.z + W.az * off, g = C.ground?.(wx, wz) ?? 0, wy = g + W.y + 0.012 * H * s + lift + Math.max(1 - smoothstep(0, tc, tau), smoothstep(tl, tl + up, tau)) * 0.085 * H * s - (W.kind === 'stroke' ? 0.28 * off : 0);
  if (act.path && !W.side) { // gerçekçi hayvan: el kafatasının tepesinden enseye, başın o andaki yüzeyinde kayar (kiriş + kubbenin payı); dönüşte yüzeyden ayrılmaz
    const P = act.path, u = clamp((t - P.t0) / P.dt, 0, P.n - 1), i = Math.min(P.n - 2, Math.floor(u)), k = u - i, T = P.top[i].map((v, j) => lerp(v, P.top[i + 1][j], k)), N = P.nape[i].map((v, j) => lerp(v, P.nape[i + 1][j], k));
    const c = [N[0] - T[0], N[1] - T[1], N[2] - T[2]], L = Math.hypot(...c) || 1, s1 = 0.85 * sl, b = 0.104 * L * 4 * s1 * (1 - s1), ny = 1 - (c[1] / L) ** 2, nn = Math.sqrt(Math.max(1e-6, ny)) /* kirişe dik, yukarı bakan yön */;
    wx = T[0] + c[0] * s1 - (c[1] / L) * (c[0] / L) * b / nn; wz = T[2] + c[2] * s1 - (c[1] / L) * (c[2] / L) * b / nn;
    wy = (C.ground?.(wx, wz) ?? 0) + T[1] + c[1] * s1 + ny * b / nn + 0.009 * H * s + (on ? 0 : 0.008 * H * s * Math.sin((Math.PI * (f - 0.6)) / 0.4)) + Math.max(1 - smoothstep(0, tc, tau), smoothstep(tl, tl + up, tau)) * 0.085 * H * s;
  }
  if (W.phi != null && !(p.sit > 0.01)) p.rotY += wrap(W.phi - p.rotY) * smoothstep(0, tc * 0.92, tau) * (1 - smoothstep(tl + 0.12, len, tau)); // çizgi karakter: durduğu yer gibi (bkz. closing) baktığı yön de ölçülen boylarla kesinleşir; hedef sağ omzunun önünde kalır
  if (C.actors[act.with].shape && a.spec.kind === 'person') { // el, hayvanın başına yandan süpürerek değil kendi yanından yükselip tepeden gelir, aynı yoldan çekilir: inek ve geyikte yaklaşırken yanağının içinden geçiyordu
    const o = Math.max(1 - smoothstep(0.45 * tc, tc, tau), smoothstep(tl, tl + 0.5 * Math.max(0.2, len - tl), tau)), hr = C.actors[act.with].shape.headR ?? 0.1 * H * s, qx = p.x - wx, qz = p.z - wz, l = Math.hypot(qx, qz) || 1, m = Math.min(0.6 * l, hr + 0.05 * H * s) * o; wx += (qx / l) * m; wz += (qz / l) * m; wy += Math.min(0.5 * hr + 0.03 * H * s, 0.12 * H * s) * o;
  }
  const dx = wx - p.x, dz = wz - p.z, c = Math.cos(p.rotY), k = Math.sin(p.rotY), sat = p.sit ?? 0, v = [(dx * c - dz * k) / s, (wy - (C.ground?.(p.x, p.z) ?? 0) - p.y - 0.3 * sat) / s, (dx * k + dz * c) / s], r = W.y / (H * s); // r: yerin boya oranı (sabit: çömelme titremez)
  if (isToon(a)) { // çizgi karakter: gövde ayaktan (az) ve kalçadan öne eğilir, dirseksiz kol omuzdan hedefe döner; el (top) yüzeyin tam üstünde durur
    const G = toonArm(a), n = W.n ?? [0, 1, 0], cw = [wx + n[0] * 0.9 * G.r, wy - 0.012 * H * s + n[1] * 0.9 * G.r, wz + n[2] * 0.9 * G.r], T = [v[0] * s + (cw[0] - wx) * c - (cw[2] - wz) * k, v[1] * s + ((a.leg?.sit ?? 0.3) * (s - 1) + 0.3) * sat /* çizgi karakter otururken yalnız p.y kadar iner */ + cw[1] - wy, v[2] * s + (cw[0] - wx) * k + (cw[2] - wz) * c];
    let left = false; if (sat > 0.5 && !PAT_SELF) { let r1 = p.rotY; PAT_SELF++; try { r1 = poseBase(C, me, act.tc, undefined, undefined, true).rotY ?? r1; } finally { PAT_SELF--; } const W1 = patSpot(C, me, act, act.tc); left = (W1.x - p.x) * Math.cos(r1) - (W1.z - p.z) * Math.sin(r1) > 0; } if (left) T[0] = -T[0]; /* kol, elin değdiği andaki yöne göre bir kez seçilir: dönerken el değiştirmez */ // oturan yerinden dönemez: hedef solundaysa sol koluyla uzanır (aynı çözüm, aynada)
    const gap = (th) => { const R = toonShoulder(G, th, sat); return Math.hypot(T[0] + G.sx, T[1] - R.y, T[2] - R.z) - 1.03 * G.L /* kolun esneme payı: yetişme sınırında gövde bir karede eğilmez */; }; let lo = -0.12, hi = lerp(0.66, 0.38, sat) /* oturan az eğilir: iri başı karşıdakine girmesin */, th = lo;
    if (gap(lo) > 0) { // en az eğimle yetişilen açı; hiç yetişilmiyorsa en çok yaklaşılan açı (ikisi süreklidir: el geri çekilirken gövde sıçramaz)
      const N = 26, st = (hi - lo) / N; let g0 = gap(lo), bi = 0, bg = g0, hit = -1; for (let i = 1; i <= N; i++) { const g = gap(lo + i * st); if (g < bg) { bg = g; bi = i; } if (g <= 0) { hit = i; break; } g0 = g; }
      if (hit > 0) { let a0 = lo + (hit - 1) * st, a1 = lo + hit * st; for (let i = 0; i < 22; i++) { const m = (a0 + a1) / 2; if (gap(m) > 0) a0 = m; else a1 = m; } th = (a0 + a1) / 2; }
      else { let a0 = lo + Math.max(0, bi - 1) * st, a1 = lo + Math.min(N, bi + 1) * st; for (let i = 0; i < 24; i++) { const m1 = a0 + (a1 - a0) / 3, m2 = a1 - (a1 - a0) / 3; if (gap(m1) < gap(m2)) a1 = m2; else a0 = m1; } th = (a0 + a1) / 2; }
    }
    const R = toonShoulder(G, th, sat), d = [T[0] + G.sx, T[1] - R.y, T[2] - R.z], ct = Math.cos(th), st = Math.sin(th), dy = d[1] * ct + d[2] * st, dz = -d[1] * st + d[2] * ct;
    p.patAt = cw; p.patK = e; /* character.js: eğilirken kalça öne gelir, el tam hedefte durur */ p.lean = lerp(p.lean ?? 0, th, e); p.walk.lean = lerp(p.walk.lean ?? 0, th - R.tf, e); { const sw = ((al) => (al > 1.2 ? al - 2 * Math.PI : al))(Math.atan2(-dz, -dy)) * e /* kol hep önden kalkar: hedef omzun ardında ve üstündeyken açı ±π'de sıçramaz */, ar = lerp(0.12, Math.asin(clamp(-d[0] / G.L, -0.95, 0.95)), e); if (left) { p.swingL = sw; p.armL = ar; p.swingR = (p.swingR ?? 0) + 0.3 * th * e; } else { p.swingR = sw; p.armR = ar; p.swingL = (p.swingL ?? 0) + 0.3 * th * e; } p.patHand = left ? 'left hand' : 'right hand'; } if (W.tight > 0) p.headTilt = (p.headTilt ?? 0) + clamp(3 * W.tight, 0, 0.32) * e * TILT_AWAY; if (sat > 0) p.headTilt = (p.headTilt ?? 0) + 0.12 * sat * e * (left ? -1 : 1) * TILT_AWAY; /* yere oturanın başı karşısındakinin başına yakındır */ /* kolu kısa, karşısındakinin başı iri: başını uzanan kolundan öteye yatırır, iki baş arasında boşluk kalır */ /* öteki kol dengeye geride kalır */
    p.squash = (p.squash ?? 1) * (1 - 0.045 * Math.sin(Math.PI * e)); p.headPitch += (0.22 * smoothstep(0.9, 0.4, r) - 0.25 * Math.max(0, th)) * e; return;
  }
  if (a.spec.kind !== 'person') { const blob = a.spec.kind === 'blob', aim = clamp(Math.atan2(Math.max(0.05, Math.hypot(v[0], v[2])), (blob ? 0.69 : 1.084) - v[1]), 0.35, 2.6); p.patAt = [wx, wy, wz]; p.swingR = -aim * e; /* el hedefe: omuzdan ölçülen açı (elin yeri: Lr·sin, Lr·cos; bkz. eşyanın eldeki yeri) */ p.armR = 0.12 - 0.10 * e; p.lean += 0.26 * smoothstep(0.75, 0.3, r) * e; p.headPitch += 0.22 * smoothstep(0.9, 0.4, r) * e; return; }
  let patLeft = false; // sağ ayak öne basıyorsa sol el okşar: kol, kalkık dizin altından geçmez
  if (sat < 0.5 && r < 0.42) { const kn = r < 0.30 ? 1 : 0, sq = kn ? 0 : (a.spec.age === 'elder' ? 0.35 : 0.8) * smoothstep(0.46, 0.34, r); /* orta boy hayvana belden değil dizlerden inilir: çömelir, sırtı daha dik kalır */ if (sq > 0) p.crouch = Math.max(p.crouch ?? 0, sq * e); p.kneel = kn * e; p.kneelHalf = kn; if (kn) { const ft = kneelFoot(C, me, act); if (ft != null) { p.kneelHalf = ft ? 1 : 0; p.kneelFoot = ft || 1; if (ft < 0) patLeft = true; if (!ft) p.lean += 0.2 * e; /* iki diz yerdeyken kalça geride kalır: gövde öne uzanır */ } } p.stoop = (kn ? 0.62 + 0.45 * smoothstep(0.24, 0.03, r) : smoothstep(0.47, 0.31, r) /* diz çökmeden önce: baş, dik duranın elinin indiği yerden (boyun ~0,46'sı) alçaksa bel o kadar eğilir; orta boy köpekte (beagle, 0,37) el havada kalıyordu */ * (1 - 0.55 * sq)) * e; } // alçaktaki hayvana tek dizinin üstünde iner
  else { const run = W.kind === 'stroke' ? W.run ?? 0 : 0, h = Math.hypot(W.x - p.x, W.z - p.z) / s + 0.25 * run / s, arm = 0.34 * H, kc = sat ? 0 : (a.spec.age === 'elder' ? 0.2 : 0.34) /* yaşlı dizini az kırar, belden eğilir */ * smoothstep(0.60, 0.44, r) /* bel hizasındaki başa yalnız belden eğilinmez: dizler de kırılır (çömelme payı), bel o kadar az bükülür */, dy = 0.82 * H - 0.16 * H * kc - (W.y - 0.28 * run) / s + 0.3 * sat /* omuz eklemi (bkz. bodyDims: shY) */ /* eğilme, okşanan yerin ORTASINA ve okşamanın en uzak ucuna göre bir kez belirlenir: el gidip gelirken gövde onunla sallanmaz (ölçülen: 0,29–0,41 rad arasında oynuyordu) */, far = h - Math.sqrt(Math.max(0.01 * H * H, arm * arm - dy * dy)) + 2.5 * Math.max(0, dy - 0.96 * arm) /* hedef kolun boyundan aşağıdaysa (omuz ondan yüksekte) omuz inecek kadar daha eğilir: el havada kalmaz */; if (kc > 0) p.crouch = Math.max(p.crouch ?? 0, kc * e); if (far > 0) p.lean += Math.max(0, clamp(far / ((sat ? 0.27 : 0.42) * H), 0, sat ? 0.85 : 0.62) - 0.3 * kc) * e; }
  p.patAt = [wx, wy, wz]; // elin o karede değeceği yer (dünya): sınama eli buna ölçer
  if (patLeft) p.patHand = 'left hand';
  p.act.pat = { left: patLeft, p: v, k: smoothstep(0, tc * 0.85, tau) * (1 - smoothstep(tl + 0.22, len, tau)) }; // önce el kalkar, sonra kol iner: başın içinden geçmez
  p.headPitch += (0.10 + 0.42 * smoothstep(0.7, 0.2, r)) * e;
}
/**
 * Tek dizinin üstüne inen kişinin öne basan ayağı hayvanın üstüne gelmesin. Hayvanın gövdesi (kuyruk sokumundan başa bir kapsül), elin değdiği
 * andaki (act.tc) gövde uzayına alınır; öne basan ayağın izi ona ölçülür. Döner: 1 sol ayak öne (alışılmış), -1 sağ ayak öne (hayvan soldaysa),
 * 0 iki yan da doluysa iki diz birden iner; null: bilinmiyor. Okşama boyunca aynıdır: seçim yolda değişmez. Saf.
 */
const DIMS = new WeakMap(); // kişinin beden ölçüleri, tarif başına bir kez (saf: yalnız tarife bağlı)
function kneelFoot(C, n, act) {
  const a = C.actors[n], b = C.actors[act.with], S = b.shape; if (!S || PAT_SELF) return null;
  let P = null, yaw = 0; PAT_SELF++; try { P = poseBase(C, n, act.tc, undefined, undefined, true); } finally { PAT_SELF--; }
  if (!PAT_DEPTH) { PAT_DEPTH++; try { yaw = poseBase(C, act.with, act.tc, undefined, undefined, true).rotY ?? 0; } finally { PAT_DEPTH--; } }
  const q = bodyAt(b, act.tc), sc = a.spec.scale ?? 1, c = Math.cos(P.rotY), k = Math.sin(P.rotY), at = (d) => { const dx = q.x + Math.sin(yaw) * d - P.x, dz = q.z + Math.cos(yaw) * d - P.z; return [(dx * c - dz * k) / sc, (dx * k + dz * c) / sc]; };
  const D = DIMS.get(a.spec) ?? (DIMS.set(a.spec, personDims(a.spec)), DIMS.get(a.spec)) /* tarif çözülerek: yalnız `seed` ile verilen kişinin yaşı tarifte yazmaz */, H = D.H, A = at(-S.tail + S.bodyR * 0.8), B = at(S.head), ab = [B[0] - A[0], B[1] - A[1]], l2 = ab[0] * ab[0] + ab[1] * ab[1] || 1e-9;
  const gap = (sd) => { let m = 9; for (let j = 0; j <= 4; j++) { const x = sd * D.thX * 1.35, z = 0.80 * D.leg + (-0.05 + 0.04 * j) * H /* ayağın izi: topuktan parmak ucuna (person-body.js: tek diz) */, u = clamp(((x - A[0]) * ab[0] + (z - A[1]) * ab[1]) / l2); m = Math.min(m, Math.hypot(x - A[0] - ab[0] * u, z - A[1] - ab[1] * u)); } return m - S.bodyR / sc - 0.035 * H; }, gl = gap(1), gr = gap(-1);
  const camL = -Math.sin(P.rotY), far = camL > 0.25 ? -1 : camL < -0.25 ? 1 : 0; // kameraya (+z) yakın yan: oradaki ayak öne basarsa kalkık diz hayvanı ve eli örter
  if (far) return (far > 0 ? gl : gr) >= -0.02 * H ? far : 0; // kameradan uzak ayak öne basar; orası doluysa iki diz iner, kameraya yakın ayak öne çıkmaz
  return gl >= 0 || gl >= gr - 0.02 * H && gl > -0.02 * H ? 1 : gr >= -0.02 * H ? -1 : 0;
}
/**
 * Çizgi karakter yerden (masadan) eşya alır ya da koyar: dizler kırılır, kalça geriye gider, gövde eller eşyanın iki yanına yetişecek kadar (en az) eğilir: önce çömelir, yetmezse belden eğilir (iri başı eşyanın üstüne gelmesin). Eller eşyayla aynı
 * zaman eğrisini izler (bkz. poseOf → attach): değme anında (act.tc) üstündedir, onunla kalkar ya da iner. Ellerin yeri p.touch = { p, g, k } (character.js). p'yi yazar. Saf.
 */
function toonPick(C, n, act, p, t) {
  const a = C.actors[n], s = a.spec.scale ?? 1, G = toonArm(a), W = contactOf(C, n, act), dx = W.x - p.x, dz = W.z - p.z, c = Math.cos(p.rotY), q = Math.sin(p.rotY);
  const v = [(dx * c - dz * q) / s, (W.y - (C.ground?.(p.x, p.z) ?? 0) - p.y) / s, (dx * q + dz * c) / s], hy = G.hy / s, up = (G.sy - G.hy) / s, La = hy - 0.02, r = clamp((C.propR?.[act.prop] ?? 0.2) / s + 0.05, 0.1, 0.36), tau = t - act.t0, tc = act.tc - act.t0;
  const cr = (u) => 2.4 * smoothstep(0, 0.7, u), ln = (u) => 0.14 + 0.74 * u, DROP = (u) => 0.72 * La * Math.tanh((0.3 / 0.72) * cr(u)), gap = (u) => { const b = ln(u), d = DROP(u); return Math.hypot(r - G.sx / s, v[1] - (hy + up) * Math.cos(b) + d, v[2] - (up - 0.32 * hy) * Math.sin(b) + 0.22 * d) - 1.04 * G.L / s; };
  let u = 1; for (let i = 0; i <= 20; i++) if (gap(i / 20) <= 0) { if (i === 0) u = 0; else { let lo = (i - 1) / 20, hi = i / 20; for (let j = 0; j < 14; j++) { const m = (lo + hi) / 2; if (gap(m) > 0) lo = m; else hi = m; } u = hi; } break; }
  const pick = act.type === 'pick', k = pick ? (tau < tc ? smoothstep(tc * 0.3, tc * 0.96, tau) : 1 - io((tau - tc) / TOON_LIFT)) : tau < tc ? smoothstep(tc * 0.2, tc, tau) : 1 - smoothstep(0.02, 0.45, tau - tc);
  const e = smoothstep(0, tc * 0.92, tau) * (pick ? 1 - smoothstep(tc, tc + 0.66, tau) /* eşyayla birlikte doğrulur: eşya eğik başın içinden geçmez */ : 1 - smoothstep(tc + 0.1, tc + 0.8, tau));
  p.lean += ln(u) * e; p.crouch = Math.max(p.crouch ?? 0, cr(u) * e); p.squat = e; p.headPitch += (0.2 - 0.38 * u) * e;
  p.touch = { p: v, k, g: r + 0.10 * (pick ? (tau < tc ? 1 - smoothstep(tc * 0.55, tc, tau) : 0) : smoothstep(0, 0.2, tau - tc)) }; // eller açık gelir, değince kapanır; koyunca açılır
}
/** Sarılan çizgi karakter: eller karşıdakinin gövdesinin iki yanına, onun göğüs hizasına gider (boyları farklıysa yüzüne değil); kısa olan yukarı, uzun olan aşağı uzanır. p'yi yazar. Saf. */
function toonHug(C, n, near, p, env) {
  const a = C.actors[n], b = C.actors[near.who], s = a.spec.scale ?? 1, G = toonArm(a), B = isToon(b) ? toonArm(b) : null, him = C.heights?.[near.who] ?? 2, ys = G.sy / s, L = G.L / s;
  const y = (B ? lerp(B.hy, B.sy, 0.55) : 0.60 * him) / s, dy = clamp(y, ys - 0.85 * L, ys + 0.5 * L), g = clamp((B ? 0.72 * B.sx : 0.15 * him) / s, 0.12, 0.42);
  p.touch = { p: [0, dy, (near.d ?? 0) / s - 0.06], g: g + 0.14 * (1 - env), k: env }; p.lean += 0.22 * smoothstep(0.1, 0.9, ys - y) * env; p.headPitch += 0.16 * clamp(ys - y, -0.6, 0.9) * env;
  // Eli doluysa: eşyayı tutan kol yana açılır, sarılmayı öteki kol yapar. Sap ve ip iki başın da dışından geçer; öteki eşya aradaki boşluğun seyirciden uzak yanında, göğüs hizasında durur.
  const prop = heldAt(a, near.t); if (!prop) return;
  const d = (near.d ?? 0) / s, away = !leftNear(C, n, near.who, near.t), E = C.actors[prop], r = (C.propR?.[prop] ?? 0.2) / s; // away: sol el seyirciden uzak yanda
  if (oneHand(C, prop)) { const ball = E.spec.kind === 'balloon', q = aside(ball ? [0.98, 0] : [0.5, 0.42], away ? [ball ? 0.95 : 0.78, 0.04] : [0.45, -0.72], env), yh = ball ? 1.3 : clamp(Math.max(0.7, ((C.heights?.[n] ?? 1.8) - (E.spec.kind === 'umbrella' ? 1.0 : 1.25)) / s) + 0.08, 0.7, 1.2) /* sapın ucu (bkz. poseOf → RAISED) */; p.tote = { x: q[0], z: q[1], k: env }; p.touch.side = [[clamp(q[0], -0.95, 0.95), yh, q[1]], null]; return; }
  const k = away ? 1 : -1, bw = (B ? 0.36 : 0.10 * him) / s + 0.06, x = k * (bw + Math.min(r, 0.4)), z = 0.55 * d, near1 = clamp(Math.min(r, 0.4) * 0.8, 0.03, 0.3), hand = [x - k * near1 * 0.5, 0.76, z - near1];
  p.tote = { x, z, k: env, low: true }; p.touch.side = away ? [hand, null] : [null, hand];
}
/** Karşıdakine dönük duran oyuncunun sol eli seyirciye (+z) yakın yanda mı. */
const leftNear = (C, n, who, t) => { const p = bodyAt(C.actors[n], t), q = bodyAt(C.actors[who], t); return q.x - p.x < -0.15 * Math.hypot(q.x - p.x, q.z - p.z); };
/** Oyuncunun t anında elinde tuttuğu eşya (yoksa null). */
const heldAt = (a, t) => { let h = null; for (const [s, q] of a.holds) if (s <= t) h = q; return h; };
/** Yandaki bir noktadan ötekine gövdenin çevresinden dolanarak geçiş ([yana, öne]): sap ya da ip başın içinden geçmez. Saf. */
function aside(from, to, k) {
  const ra = Math.hypot(...from), rb = Math.hypot(...to), a = Math.atan2(from[1], from[0]), b = Math.atan2(to[1], to[0]), r = lerp(ra, rb, k) + 0.12 * ra * Math.sin(Math.PI * k), v = lerp(a, b, k);
  return [Math.cos(v) * r, Math.sin(v) * r];
}
/** Balon, şemsiye ve tabela tek elde, yukarıda taşınır: iki elin buluşacağı bir yeri yoktur. */
const oneHand = (C, prop) => { const k = C.actors[prop]?.spec.kind; return k === 'balloon' || RAISED.has(k); };
/** Veren çizgi karakter eşyayı iki elin buluşacağı yüksekliğe (contactOf) uzatır: kısaya indirir, uzuna kaldırır. Kolun açısı eşyayı da taşır (bkz. poseOf → sw). p'yi yazar. Saf. */
function toonGive(C, n, act, p, t) {
  const tau = t - act.t0, tc = act.tc - act.t0, len = act.t1 - act.t0, e = smoothstep(0, tc * 0.9, tau) * (1 - smoothstep(tc + 0.06, len, tau)), off = 1 - smoothstep(tc + 0.1, len, tau), low = clamp(1 - giveLift(C, n, act), -0.6, 0.8);
  p.swingL = p.swingR = lerp(-1.15, -giveAim(C, n, act), e) * off; p.armL = p.armR = 0.3; p.lean += (0.12 + 0.30 * Math.max(0, low)) * e; p.crouch = Math.max(p.crouch ?? 0, 0.9 * Math.max(0, low) * e); p.headPitch += 0.3 * low * e;
}
/** Verenin eşyayı uzatacağı yükseklik (1: kendi göğüs hizası) ve kolun ona göre açısı (aşağıdan öne, radyan). */
const giveLift = (C, n, act) => { const W = contactOf(C, n, act); return (W.y - (C.ground?.(W.x, W.z) ?? 0)) / (0.92 * (C.actors[n].spec.scale ?? 1)); };
const giveAim = (C, n, act) => clamp(Math.acos(clamp((1.084 - 1.03 * giveLift(C, n, act)) / 0.745, -0.8, 0.8)), 0.65, 2.3);
/** Alan çizgi karakter: eller, verenin uzattığı eşyanın iki yanına değme anında varır, onunla birlikte göğsüne çekilir. Veren de çizgi karakterse eşyanın o andaki yeri kolunun açısından bilinir; değilse buluşma noktasıdır. p'yi yazar. Saf. */
function toonTake(C, n, act, p, t) {
  const a = C.actors[n], b = C.actors[act.with], s = a.spec.scale ?? 1, W = contactOf(C, n, act), c = Math.cos(p.rotY), q = Math.sin(p.rotY), tau = t - act.t0, tc = act.tc - act.t0, grip = C.grips?.[act.prop] ?? 0.15, sb = b.spec.scale ?? 1;
  const y = isToon(b) ? (1.084 - 0.745 * Math.cos(giveAim(C, act.with, { ...act, with: n }))) * sb + grip : W.y - (C.ground?.(W.x, W.z) ?? 0), dx = W.x - p.x, dz = W.z - p.z, ys = toonArm(a).sy / s;
  const k = tau < tc ? smoothstep(tc * 0.25, tc * 0.96, tau) : 1 - io((tau - tc) / 0.35), r = clamp((C.propR?.[act.prop] ?? 0.2) / s + 0.05, 0.1, 0.36);
  p.touch = { p: [(dx * c - dz * q) / s, y / s - p.y, (dx * q + dz * c) / s], k, g: r + 0.10 * (tau < tc ? 1 - smoothstep(tc * 0.5, tc, tau) : 0) }; p.headPitch += 0.3 * clamp(ys - y / s, -0.8, 0.6) * k; p.toes = Math.max(p.toes ?? 0, 0.5 * smoothstep(0.25, 0.7, y / s - ys) * k);
}
/** İnsan eşyaya uzanır: noktanın gövde uzayındaki yeri (act.reach.p), payı (k); uzak nokta için eğilir, alçak nokta için çömelir. p'yi yazar. */
function reachTo(C, n, act, p, t) {
  const a = C.actors[n], s = a.spec.scale ?? 1, H = tall(C, n) / s, W = contactOf(C, n, act), dx = W.x - p.x, dz = W.z - p.z, c = Math.cos(p.rotY), q = Math.sin(p.rotY), sat = p.sit ?? 0;
  const v = [(dx * c - dz * q) / s, (W.y - (C.ground?.(p.x, p.z) ?? 0) - p.y - 0.3 * sat) / s, (dx * q + dz * c) / s], tau = t - act.t0, tc = act.tc - act.t0, len = act.t1 - act.t0, before = act.type === 'give' || act.type === 'put';
  const go = smoothstep(0, tc * 0.92, tau), back = 1 - smoothstep(tc + (before ? 0.12 : 0.04), before ? len : tc + (len - tc) * 0.85, tau), e = go * back; // e: gövdenin payı
  const h = Math.hypot(v[0], v[2]), r = v[1] / H, low = 0.30 * H * sat, shY = 0.80 * H - (sat ? spot(C, n, t).low / s : 0), arm = 0.34 * H, dy = shY - v[1];
  const table = sat < 0.5 && r >= 0.21 && r < 0.42 && (C.restAt?.(W.x, W.z) ?? 0) > 0.12 * H * s; // masanın, sehpanın üstündeki eşya: çömelmeden, kalçadan öne eğilerek alınır (dizler az kırılır, yana açılmaz)
  if (table) { p.lean += clamp(0.42 + 0.9 * smoothstep(0.42, 0.21, r), 0, 0.95) * e; p.stoop = 0.22 * smoothstep(0.42, 0.21, r) * e; }
  else if (sat < 0.5 && r < 0.42) { const kn = r < 0.21 ? 1 : 0; p.kneel = kn * e; /* yerdeki eşyaya tek dizinin üstüne iner: önce bir ayak öne basar, ağırlık ona geçer, arkadaki diz yere gelir (iki diz birden düşmez). Öne basan ayak kameradan uzak olandır, eşyanın yanına basar; çok geniş eşyada yer kalmaz, iki diz iner */
    if (kn && act.at) { const R = (C.propR?.[act.prop] ?? 0.1) / s, L = bodyAt(a, act.t0), yw = Math.atan2(W.x - L.x, W.z - L.z), room = R + 0.045 * H; if (room < 0.19 * H) { p.kneelHalf = 1; p.kneelFoot = Math.sin(yw) > 0.25 ? 1 : Math.sin(yw) < -0.25 ? -1 : 1; p.kneelOut = room / H; } }
     p.stoop = (kn ? 0.35 + 1.15 * smoothstep(0.21, 0.03, r) : smoothstep(0.44, 0.22, r)) * e; }
  else { const far = h - Math.sqrt(Math.max(0.01 * H * H, arm * arm - dy * dy)); if (far > 0) p.lean += clamp(far / ((sat ? 0.27 : 0.42) * H), 0, sat ? 0.85 : 0.62) * e; if (dy > arm) p.stoop = clamp((dy - arm) / (0.2 * H), 0, 1) * e; } void low;
  p.act.reach = { p: v, k: before || (tau < tc && p.hold && !p.hold.soon) ? go : 1 - smoothstep(tc + 0.03, tc + 0.5, tau), down: !!W.down, loose: before ? smoothstep(tc, tc + 0.16, tau) : 0 };
  p.headPitch += 0.5 * smoothstep(0.5, 0.1, r) * e;
}
/**
 * Kapıyı açan ya da kapatanın o andaki payları. e: gövdenin durduğu yerden eşiğe kayması (0–1; iterken kanatla birlikte gider, sonra geri çekilir; çekerken önce gider, kanatla döner),
 * g: elin kolda olması (0–1; kanat dönerken 1). act.arg: { to, door, ts, back, push } (bkz. compileScript → hand). Saf.
 */
function doorStep(act, t) {
  const { push, ts, back } = act.arg, te = ts + DOOR_SWING, g = smoothstep(push ? act.t0 : ts - 0.4, ts, t) * (1 - smoothstep(te, te + DOOR_FREE, t));
  const ez = (u) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(u)); // gövde kosinüsle hızlanır ve yavaşlar: ivmesi küçük kalır, kadraj sarsılmaz
  const e = push ? ez((t - ts - 0.08) / (DOOR_SWING - 0.08)) * (back ? 1 - ez((t - te - 0.12) / (back + DOOR_FREE - 0.2)) : 1) : ez((t - act.t0) / (ts - act.t0 - 0.12)) * (1 - ez((t - ts) / DOOR_SWING));
  const seg = push ? (back && t > te ? [te + 0.12 + back + DOOR_FREE - 0.2, te + 0.12] : [ts + 0.08, te]) : t < ts ? [act.t0, ts - 0.12] : [te, ts];
  return { e, g, seg, b: act.arg.free > DOOR_FREE && t >= te ? 1 - ez((t - te) / act.arg.free) : g }; // b: gövdenin kulpa dönük kalma payı
}
/** Kapı eylemindeki oyuncunun eşiğe doğru kayması: [dx, dz, e] ya da null. Kadraj da bunu izler (spot). Saf. */
function doorShift(C, a, t, L, soft = 0) {
  for (const act of a.acts) if (act.type === 'door' && t > act.t0 - soft && t < act.t1 + soft) { const d = C.doors?.[act.arg.door]; if (!d) return null; const S = doorSpots(d).sill; let e = 0; if (soft) { for (let i = -3; i <= 3; i++) e += (4 - Math.abs(i)) / 16 * doorStep(act, clamp(t + (i * soft) / 3, act.t0, act.t1)).e; if (t > act.t1) e *= 1 - (t - act.t1) / soft; } else e = doorStep(act, t).e; return [(S[0] - L.x) * e, (S[1] - L.z) * e, e, act]; } // soft: kadraj için yumuşatılmış (kamera adımla birlikte sarsılmaz)
  return null;
}
/**
 * Kapıyı açan ya da kapatan: gövde eşiğe iki küçük adım atar (basan ayak kaymaz, dönüşte geri geri gider), topuza döner ve uzanır. İnsanda el topuzun üstünde kalır:
 * topuzun gövde uzayındaki yeri p.act.door = { p, k, r } olarak gider (person-body.js → solve). p'yi yazar.
 */
function doorHand(C, n, act, p, t, held) {
  const a = C.actors[n], d = C.doors?.[act.arg.door]; if (!d) return;
  const s = a.spec.scale ?? 1, H = tall(C, n), S = doorSpots(d).sill, { e, g, b, seg } = doorStep(act, t), dx = S[0] - p.x, dz = S[1] - p.z, need = Math.hypot(dx, dz);
  if (need > 0.02 && e > 0) {
    p.x += dx * e; p.z += dz * e;
    if (!p.sit) { const Q = a.leg?.quad ? QUAD_GAITS.walk : { duty: 0.6 }, cyc = hasFeet(a) && isToon(a) ? stridesOf(a, need, seg) : need > 0.44 * H ? 2 : 1, w = 4 * e * (1 - e) * clamp(0.36 + 0.9 * need, 0, 0.9); if (w > p.walk.amount) Object.assign(p.walk, { phase: Math.PI * 2 * e * cyc, amount: w, soft: 1, run: false, gait: 'walk', quadGait: 'walk', duty: Q.duty, F: (need * Q.duty) / 2 / cyc / s, dir: Math.atan2(dx, dz), bank: 0, ...(hasFeet(a) && { feet: { ...stepFeet(need / s, e, (t - seg[0]) / (seg[1] - seg[0]), false, cyc, footH(C, n)), seg } }) }); }
  }
  const K = knobAt(d, doorsAt(C, t)[act.arg.door]); if (d.kind === 'fridge') { const x = K[0] - p.x, z = K[1] - p.z, l = Math.hypot(x, z) || 1, m = clamp(l - 0.27 * H, 0, 0.45) * b; p.x += (x / l) * m; p.z += (z / l) * m; } // kısa kollu (çocuk) kulpa sokulur
  const kx = K[0] - p.x, kz = K[1] - p.z, far = Math.hypot(kx, kz), turn = !act.arg.push && t < act.arg.ts ? smoothstep(0.3, 1, (t - act.t0) / (act.arg.ts - act.t0)) /* ardındaki kapıya dönen, standing()'in hızıyla döner: adımın payıyla döndürülünce yarım turu on karede atıyordu */ : Math.max(b, e * (act.arg.push && !act.arg.back ? 1 - smoothstep(act.t1 - DOOR_FREE - 0.12, act.t1, t) : 1)) /* eşikten geçip giden, kolu bırakırken yoluna döner: dönüklük eylemle birlikte tek karede bitmez */, yaw = Math.atan2(kx, kz);
  p.rotY += wrap(yaw - p.rotY) * turn; // gövde topuzu izler
  const push = act.arg.push ? 1 : -0.5, c = Math.cos(p.rotY), q = Math.sin(p.rotY), ground = C.ground?.(p.x, p.z) ?? 0;
  p.lean += (0.04 + 0.03 * push + clamp((far - 0.30 * H) / (0.6 * H), 0, 0.3)) * g; p.headPitch += 0.08 * g;
  if (held && !['balloon', 'umbrella', 'sign'].includes(held)) return; // eli dolu: omzuyla iter (balon, şemsiye ve tabela sol eldedir)
  p.swingR = -(1.02 + 0.16 * push) * g; p.armR = 0.12 + 0.05 * g;
  if (a.spec.kind === 'person') p.act.door = { p: [(kx * c - kz * q) / s, ((d.kind === 'fridge' ? FRIDGE.y : KNOB_Y) - ground - p.y) / s, (kx * q + kz * c) / s], k: g, r: (d.kind === 'fridge' ? 0.014 : 0.035) / s, bar: d.kind === 'fridge' };
}
/** Sokulmanın ölçüleri: d: duruştaki uzaklık, need: kişi başına yürünecek yol, k: o andaki payı (0–1), sum: yürüyenlerin sayısı. Gidiş ve dönüş: sarılmada adım boyunca kalınır; elden ele verişte eller eşya geçerken buluşur. */
function closing(C, n, act, t) {
  const o = act.with ?? act.arg, b = C.actors[o], a = C.actors[n];
  if (act.type === 'pat') { // okşayan, elinin yettiği yere sokulur; el kalkarken geri çekilir
    const W = patSpot(C, n, act, act.tc), L = bodyAt(a, t), dx = W.sx - L.x, dz = W.sz - L.z, d = Math.hypot(dx, dz), need = resting(a, t).sit > 0.01 || a.moves.some((m) => t > m.t0 && t < m.t1) ? 0 : clamp(d, 0, 1.5), tau = t - act.t0;
    return need < 0.015 ? { who: null, d, need: 0, k: 0, sum: 0 } : { who: null, d, need, dx, dz, mine: 1, sum: 1, seg: t < act.tl ? [act.t0, lerp(act.t0, act.tc, 0.92)] : [act.t1, act.tl + 0.12], k: smoothstep(0, (act.tc - act.t0) * 0.92, tau) * (1 - smoothstep(act.tl - act.t0 + 0.12, act.t1 - act.t0, tau)) };
  }
  if (act.at) { // yerdeki ya da masadaki eşya: yalnız uzanan yürür; çok yakınsa yarım adım geri alır
    const L = bodyAt(a, t), dx = act.at[0] - L.x, dz = act.at[1] - L.z, d = Math.hypot(dx, dz), sat = resting(a, t).sit > 0.01, sc = a.spec.scale ?? 1, want = act.type === 'eat' ? a.shape.nose * 0.96 + act.r : a.spec.kind === 'person' ? ((C.restAt?.(...act.at) ?? 0) < 0.12 * (C.heights?.[n] ?? 2) ? 0.21 : 0.27) * (C.heights?.[n] ?? 2) : a.shape ? a.shape.nose : 0.7 * sc, need = sat || d < 1e-3 || a.moves.some((m) => t > m.t0 && t < m.t1) ? 0 : clamp(d - want + (act.adj ?? 0), act.adj != null ? -Math.max(0.9, want + 0.6) /* yiyeceğin üstünde duran uzun gövdeli hayvan burnu yiyeceğe gelene kadar geri çekilir */ : -0.5, 1.6); /* adj: gerçekçi hayvanın eğilmiş başının gerçek uzanışı (kurulumda ölçülür): burun yiyeceğin yüzeyinde durur */
    const len = act.t1 - act.t0, tc = (act.tw ?? act.tc) - act.t0, tau = t - act.t0, late = act.tw ? 0.15 : 0, back = act.tw ? act.tb + 0.25 : eatBack(len, tc) /* yatmış olan kalktıktan sonra, yaklaştığı sürede geri çekilir */; if (Math.abs(need) < 0.015) return { who: null, d, need: 0, k: 0, sum: 0 };
    return { who: null, d, need, dx, dz, mine: 1, sum: 1, seg: tau < tc ? [act.t0, act.t0 + tc * 0.92] : [act.t0 + len, act.t0 + tc + (len - tc) * 0.2], k: smoothstep(0, tc * 0.92, tau) * (1 - smoothstep(act.type === 'eat' ? Math.max(tc, len - back + late) : tc + (len - tc) * 0.2, act.type === 'eat' ? len - 0.25 + late : len, tau)) }; /* yiyen, başı yemekteyken yerinde kalır: çiğnerken geri çekilmez */
  }
  if (!b || b.isProp) return null;
  const q = bodyAt(b, t), L = bodyAt(a, t), dx = q.x - L.x, dz = q.z - L.z, d = Math.hypot(dx, dz), hug = act.type === 'hug', want = hug ? hugWant(C, n, o, act) : reachOf(C, n, act.t0) + reachOf(C, o, act.t0);
  const move = (r) => (r.spec.kind !== 'model' && r.spec.kind !== 'cutout' && !r.spec.actor && resting(r, t).sit < 0.01 ? 1 : 0), near = !hug && !a.shape !== !b.shape && d < want - 0.03 /* hayvana yiyecek uzatan onun burnunun içinde durmaz: iki ayaklı yarım adım geri çekilir, el ağzın önünde buluşur */, mine = near && a.shape ? 0 : move(a), sum = near ? (a.shape ? move(b) : mine) : mine + move(b), need = near ? (sum ? Math.max(d - want, -1) : 0) : clamp((d - want) / Math.max(1, sum), 0, hug ? 0.95 : 0.5 + 1.5 * (act.lag ?? 0));
  if (!sum || Math.abs(need) < 0.015 || d < 1e-3) return { who: o, d, need: 0, k: 0, sum };
  const len = act.t1 - act.t0, in1 = hug ? (a.spec.kind === 'person' || b.spec.kind === 'person' ? clamp(0.55 + 0.35 * need, 0.35, len * 0.36) : clamp(0.3 + 0.3 * need, 0.35, len * 0.3)) : 0.46 + (act.lag ?? 0) * 0.95, out = hug ? Math.min(0.45 + 0.4 * need, len * 0.28) : 0.46 + (act.lag ?? 0) * 0.95, tau = t - act.t0;
  return { who: o, d, need, dx, dz, mine, sum, seg: tau < in1 || tau < len / 2 ? [act.t0, act.t0 + in1] : [act.t1, act.t1 - out], k: smoothstep(0, in1, tau) * (1 - smoothstep(len - out, len, tau)) };
}
/** Sarılırken iki gövde merkezi arasındaki uzaklık: insanlarda person-act.js → hugGap, ötekilerde gövdelerin yarı enleri. */
function hugWant(C, a, b, act) {
  const A = C.actors[a], B = C.actors[b], h = (n) => C.heights?.[n] ?? 2, person = (x) => x.spec.kind === 'person', sits = (x) => seated(x.spec) || x.sits.some(([s, v]) => v && s < act.t0) && resting(x, act.t0).sit > 0.5;
  if (person(A) && person(B) && (sits(A) || sits(B))) return 0.30 * (sits(A) ? tall(C, a) : tall(C, b)); // oturanın dizleri aradadır: ayaktaki eğilerek uzanır
  if (person(A) !== person(B)) { const [m, o] = person(A) ? [a, b] : [b, a], O = C.actors[o]; return O.shape ? O.shape.head * 0.62 + 0.10 * h(m) : 0.086 * h(m) + (O.spec.kind === 'bird' ? 0.76 : 0.86) * (O.spec.scale ?? 1); }
  const one = (x, n) => (x.spec.kind === 'person' ? 0.078 * h(n) : x.shape ? x.shape.nose * 0.62 : (x.spec.kind === 'bird' ? 0.56 : x.spec.kind === 'blob' && !A.shape && !B.shape ? 0.6 /* gövdesi başıdır: iki iri baş iç içe girmesin, uzanan kolu yetişir */ : 0.5) * (x.spec.scale ?? 1));
  return A.spec.kind === 'person' && B.spec.kind === 'person' ? hugGap(h(a), h(b)) : one(A, a) + one(B, b);
}
/** Gövdenin yeri: oturan kişide oturağın üstü. */
function bodyAt(a, t) { const L = locate(a, t), R = a.seats?.length ? resting(a, t) : null; return R?.seat && R.sit > 0 ? { ...L, x: lerp(L.x, R.seat.x, R.sit), z: lerp(L.z, R.seat.z, R.sit) } : L; }
/** Kişinin ayaktaki boyu (tekerlekli sandalyedekinin heights değeri oturan boyudur). */
const tall = (C, n) => (C.heights?.[n] ?? 2) * (seated(C.actors[n].spec) ? 1.42 : 1);
/** İnsanın sarılması için karşıdakinin ölçüleri (person-body.js → solve). Hayvanda insan başın yanına kayar ve kollarını boynuna dolar. */
function hugOf(C, n, near, p, t, env) {
  const a = C.actors[n], b = C.actors[near.who], h0 = tall(C, n), him = C.heights?.[near.who] ?? 2, R = resting(b, t), bs = b.spec.kind === 'person', sat = seated(b.spec) ? 1 : bs ? R.sit : 0, still = seated(a.spec) || (p.sit ?? 0) > 0.5, w = hugWant(C, n, near.who, p.act), m = 0.07 * h0, H = { d: near.d > w ? w + m * Math.tanh((near.d - w) / m) : near.d, h: him, sat }; // ayrılırken kollar, uzaklaşanın sırtına dek uzamaz: sarıldığı yerde çözülür. Yoksa kol bir karede dümdüz olup dirsek savruluyordu
  if (bs) { if (sat > 0 && !seated(b.spec)) H.h = lerp(him, him - (b.seatDims ? b.seatDims.low + b.seatDims.h - (R.seat?.h ?? b.seatDims.h) : 0.28 * him), sat); H.kneel = !still && sat < 0.5 && kneelsTo(h0, him); if (!seated(b.spec) && sat < 0.5 && !still && kneelsTo(him, h0)) H.h = him * KNEEL; return H; }
  if (!b.shape) { H.toon = 0.40 * (b.spec.scale ?? 1); H.kneel = !still && kneelsTo(h0, him); return H; }
  const q = locate(b, t), S = b.shape, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, side = ux >= 0 ? 1 : -1, off = still ? 0 : (S.headR * 0.95 + 0.055 * h0) * env; // insan hayvanın seyirciden uzak yanındadır: ikisinin yüzü de görünür
  p.x += uz * off * side; p.z -= ux * off * side; const nx = q.x - ux * S.head * 0.55 - p.x, nz = q.z - uz * S.head * 0.55 - p.z, c = Math.cos(p.rotY), s = Math.sin(p.rotY);
  H.neck = [nx * c - nz * s, him * 0.60, nx * s + nz * c]; H.r = S.headR * 0.62; H.kneel = !still && him < h0 * 0.85; return H;
}
/** Uzatılan elin gövdeden uzaklığı (eşya alıp verirken). */
const reachOf = (C, n, t) => { const a = C.actors[n], s = a.spec.scale ?? 1; return a.spec.kind === 'person' ? (seated(a.spec) || a.sits.length && resting(a, t).sit > 0.5 ? 0.30 : 0.24) * tall(C, n) : a.shape ? a.shape.nose * 1.05 : 0.72 * s; };
const AIRBORNE = new Set(['spin', 'jump', 'hop', 'fall', 'sleep']); // bu eylemlerde ayaklar gövdeyle gider
const TOON_LIFT = 0.5; // çizgi karakterin yerden aldığı eşyanın ele yerleşme süresi (sn)
const HOLD_T = 0.32; // eşya alınca ya da bırakınca kolların yeni duruşa varma süresi (sn)
/** Çizgi karakterin gündelik eşyayı tutarken kollarının açıklığı: küçük eşyada eller göğsün önünde birleşir. */
const CUP_ARMS = { cup: -0.50, phone: -0.62, letter: -0.42, key: -0.66, flower: -0.66, bouquet: -0.60, bag: -0.66, lantern: -0.66, book: -0.36, plate: -0.36, bowl: -0.42, toy: -0.48, tray: -0.08 };
/** Eşya tutan kolların duruşu: [armL, armR, swingL, swingR, armLock, armLockL, lean]. free: boş kolların o andaki değeri. */
function holdArms(kind, mode, quad, free) {
  if (kind === 'balloon') return [1.75, free[1], free[2], free[3], 0, 1, 0]; // balon yanda, kol havada
  if (RAISED.has(kind)) return [0.22, free[1], -1.25, free[3], 0, 1, 0]; // şemsiye ve tabela tek elde, yukarıda
  if (!kind || quad) return free; // dört ayaklılar ağzında ya da sırtında taşır
  return mode === 'carry' ? [-0.2, -0.2, -0.95, -0.95, 1, 0, -0.05] : CUP_ARMS[kind] != null ? [CUP_ARMS[kind], CUP_ARMS[kind], -1.15, -1.15, 1, 0, 0] : [0.3, 0.3, -1.15, -1.15, 1, 0, 0]; // carry: kucakta, kollar eşyayı sarar
}
/**
 * Açık planla adım atarken (stepFeet) gövde de dönüyorsa: yerdeki ayak bastığı yönde kalır, havadaki ayak yeni yöne döner. Adımın başında ve sonunda ayakların yönü, yerinde dönüşün
 * (turnSteps) o anlardaki kaydıdır: iki düzen birbirine eklenir, ayak bir karede yön değiştirmez. Döner: turnSteps'in kaydı ya da null. Saf.
 */
function planTurn(a, feet, t, yawAt, plantAt) {
  const w = (x) => wrap(x), shown = (q) => yawAt(q - bodyLag(a, q)), stepT = 0.52, side = (q) => { const y = shown(q), T = turnSteps((x) => yawAt(plantAt(x, q) - BODY_LAG), q, y, null, stepT, a.grid, a.grid && ((i) => stepPlace(a, i, q, y, (x) => plantAt(x, q)))); return { y, d: T ? T.d : ZERO2, s: T ? T.s : null, T }; };
  const A = side(feet.seg[0]), B = side(feet.seg[1]), own = 1 - smoothstep(0, 0.17, t - Math.min(...feet.seg)) /* başlarken yarım kalan adım sürer: havadaki ayak bir karede yere inmez */, N = own > 0 ? side(t) : null, F = [feet.L, feet.R], mix = (i) => F[i].e;
  const sweep = (p, q) => { let s = 0, y = shown(p); for (let i = 1; i <= 12; i++) { const z = shown(p + ((q - p) * i) / 12); s += w(z - y); y = z; } return s; } /* yarım turdan büyük dönüş de olur: iki ucun farkı değil, gövdenin geçtiği yol */, da = -sweep(feet.seg[0], t), turn = sweep(feet.seg[0], feet.seg[1]);
  const out = { d: [0, 1].map((i) => da + lerp(A.d[i], turn + B.d[i], mix(i))), k: [0, 0], c: [0, 0] }; if (A.s || B.s) Object.assign(out, { s: [0, 1].map((i) => [0, 1].map((j) => lerp(A.s?.[i][j] ?? 0, B.s?.[i][j] ?? 0, mix(i)))), u: [-1, -1], m: [0, 0] });
  if (N?.T) { const T = N.T; for (const i of [0, 1]) { out.d[i] = lerp(out.d[i], out.d[i] + w(T.d[i] - out.d[i]), own); out.k[i] = T.k[i] * own; } out.c = T.c; if (T.s && out.s) { out.s = out.s.map((v, i) => v.map((x, j) => lerp(x, T.s[i][j], own))); out.u = T.u; out.m = T.m.map((v) => v * own); } }
  return out;
}
/** t'den az önce ya da o sırada açık planla (stepFeet) atılan adımların süreleri [[başı, sonu]]. */
function planSpans(C, n, t) {
  const a = C.actors[n], out = [], add = (act, q) => { const S = act.type === 'door' ? (C.doors?.[act.arg.door] ? doorStep(act, q) : null) : closing(C, n, act, q); if (S?.seg && (act.type === 'door' || (S.need && S.mine))) { const v = [Math.min(...S.seg), Math.max(...S.seg)]; if (v[0] <= t && !out.some((o) => o[0] === v[0])) out.push(v); } };
  for (const act of a.acts) if (act.t0 <= t && act.t1 > t - 2.5 && (act.type === 'door' || act.type === 'hug' || act.type === 'give' || act.type === 'take' || act.type === 'pat' || act.at)) { add(act, act.t0 + 1e-3); add(act, act.t1 - 1e-3); if (act.type === 'door') add(act, act.arg.ts + 0.1); }
  return out;
}
const ZERO2 = [0, 0], JUMPS = new WeakMap();
/** Yürüyüşün başladığı yerin, bir öncekinin bittiği yere uzaklığı [x, z]: kapı eşiğine eylemin içinde adım atılınca sıfır değildir. Yollar yeniden planlanınca yenisi hesaplanır. */
function jumpOf(a, m) { let J = JUMPS.get(m); if (!J || J.at !== m.from) { const i = a.moves.indexOf(m), p = i ? a.moves[i - 1].to : a.start; J = [m.from[0] - p[0], m.from[1] - p[1]]; J.at = m.from; JUMPS.set(m, J); } return J; }
/** Ayakta dönerken ayakları tek tek basan türler (poz: p.walk.turn). */
/** i. yuvada kalkan ayağın basacağı yerin, gövdenin t anındaki yerine uzaklığı: gövdenin eksenlerinde [yana, öne], karakter birimi (bkz. motion.js → footfalls). Son iki adım varış duruşuna basar, yola çıkmadan kimse adım atmaz. */
function stepPlace(a, i, t, yaw, held) {
  let q = a.grid.time(i + 1.5); for (const { m, s, n } of a.grid.few) { if (i < s && q > m.t0) { q = m.t0; break; } if (i >= s + n - 2 && q < m.t1) q = m.t1; }
  q = held(q); const P = locate(a, q); let x = P.x, z = P.z; const L = locate(a, t); for (const m of a.moves) if ((q >= m.t0) !== (t >= m.t0)) { const [jx, jz] = jumpOf(a, m), k = q >= m.t0 ? 1 : -1; x -= jx * k; z -= jz * k; } /* eylemin içinde alınan yol (kapı eşiğine adım) yürüyüş kaydında sıçramadır: o yolu eylemin kendi adımları aldı, ayak oraya önceden uzanmaz */ const dx = (x - L.x) / (a.spec.scale ?? 1), dz = (z - L.z) / (a.spec.scale ?? 1), c = Math.cos(yaw), k = Math.sin(yaw); return [c * dx - k * dz, k * dx + c * dz];
}
const plants = (spec) => spec.kind !== 'model' && spec.kind !== 'cutout' && !spec.actor;

/**
 * Gerçekçi hayvanın çevresinden ve kendinden duyduğu (beast.js): p.notice = [sin, cos, k], konuşan ve yürüyenlerin yönü (başa göre; yakın olan ağır basar, geçiş yumuşaktır);
 * p.still: ne yürüyor, ne dönüyor, ne bir eylem yapıyor (0–1; harekete yarım saniye kala iner, bakış bir karede kesilmez), p.talk: kendi repliğinin payı (0–1), p.hush: bir başkası konuşuyor (hayvan durulur), p.pant: koşudan sonraki soluma (0–1). Saf.
 */
function animalSense(C, n, a, p, t, cam) { // çizgi hayvan da okur: kulakları ve başı (character.js)
  let S = 0, K = 0, W = 0, hush = 0; p.talk = 0; p.pant = 0;
  const env = (t0, t1) => smoothstep(t0 - 0.12, t0 + 0.2, t) * (1 - smoothstep(t1 - 0.05, t1 + 0.45, t));
  for (const l of a.lines) p.talk = Math.max(p.talk, env(l.start, l.end));
  for (const m of a.moves) if (m.run && t > m.t0 + 0.6) p.pant = Math.max(p.pant, smoothstep(m.t0 + 0.6, m.t0 + 2, t) * (1 - smoothstep(m.t1 + 2.5, m.t1 + 5.5, t)));
  for (const q of C.names) { const b = C.actors[q]; if (q === n || b.isProp) continue; let k = 0; for (const l of b.lines) k = Math.max(k, env(l.start, l.end)); hush = Math.max(hush, k); for (const m of b.moves) if (!m.legacy) k = Math.max(k, 0.5 * env(m.t0, m.t1)); if (k <= 0) continue; const o = locate(b, t), dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz), w = k / (1 + (d / 4) ** 2), y = Math.atan2(dx, dz) - p.rotY - (p.headYaw ?? 0); S += Math.sin(y) * w; K += Math.cos(y) * w; W += w; }
  let busy = 0, y0 = null; const T = (d) => facing(C, a, n, locate(a, t + d), t + d, cam).yaw; for (let k = -3; k <= 4; k++) { const y1 = T(k * 0.15); if (y0 !== null) busy = Math.max(busy, smoothstep(0.02, 0.22, Math.abs(wrap(y1 - y0))) * (1 - smoothstep(0.1, 0.55, Math.abs(k * 0.15 - 0.075)))); y0 = y1; }
  for (const m of a.moves) busy = Math.max(busy, smoothstep(m.t0 - 0.55, m.t0 - 0.1, t) * (1 - smoothstep(m.t1 + 0.05, m.t1 + 0.6, t)));
  for (const x of [...a.acts, ...(a.pats ?? [])]) busy = Math.max(busy, smoothstep(x.t0 - 0.35, x.t0 + 0.1, t) * (1 - smoothstep(x.t1 - 0.15, x.t1 + 0.4, t)));
  p.still = 1 - busy; p.hush = hush; if (W > 1e-4) { const l = Math.hypot(S, K) || 1, k = Math.min(1, l); p.notice = [(S / l) * k, (K / l) * k, k]; }
}

/** Yan yana duran hayvanlar aynı anda kıpırdamaz. life: çizgi hayvanın kendi zamanı (0–1); beat: gerçekçi hayvanda, kadroda kendinden önce aynı türden ve aynı tohumlu kaç hayvan olduğundan çıkar (ilki 0). */
function beatOf(C, n) {
  const key = (q) => { const s = C.actors[q].spec; return [s.kind, s.species, s.seed].join('|'); }, k = C.names.slice(0, C.names.indexOf(n)).filter((q) => key(q) === key(n)).length;
  return { life: (0.23 + C.actors[n].seed * 0.381) % 1, beat: (k * 0.381) % 1 };
}

// ── İkincil hareket ──
// Kulak, kuyruk, anten, şapka, atkı, saç ve tutulan eşya gövdeyi gecikmeyle izler, durunca bir iki kez sallanıp oturur.
// Benzetim yok: gövdenin son 0,65 sn'lik yolu saf poz fonksiyonundan örneklenir ve sönümlü yayın dürtü tepkisiyle katlanır
// (bkz. motion.js → springLag). İki yay: sıkı ve hızlı (anten, dik kulak), gevşek ve ağır (kuyruk, sarkık kulak, atkı).
const SEC_DT = 0.05, SEC_N = 13, PAW_T = 0.18; /* PAW_T: dört ayaklının pati hareketinin yumuşatma penceresi (yarısı, sn) */
const K_FAST = springKernel(17, 0.3, SEC_DT, SEC_N), K_SLOW = springKernel(9.5, 0.42, SEC_DT, SEC_N), K_ARM = springKernel(15, 0.5, SEC_DT, SEC_N);
function secondary(C, n, t, bpm, cam, rotY, headYaw) {
  const N = SEC_N + 2, X = new Array(N), Z = new Array(N), Y = new Array(N), W = new Array(N), P = new Array(N), arms = [[], [], [], []]; // arms: kolların açıları [swingL, armL, swingR, armR]; önkol ve el omzu yayla izler (character.js)
  let moving = false; const toonBody = isToon(C.actors[n]);
  for (let j = 0; j < N; j++) {
    const q = poseBase(C, n, t - (j - 1) * SEC_DT, bpm, cam, true), wk = q.walk;
    // Adımın gövdeyi indirip kaldırması (yaklaşık; asıl eğri karakterin yürüyüş çözücüsündedir).
    const bob = wk.amount > 0 ? wk.amount * (wk.run ? 0.07 : 0.045) * Math.sin(2 * Math.PI * (wk.phase / Math.PI + (wk.duty ?? 0.5) - 0.37)) : 0;
    X[j] = q.x; Z[j] = q.z; Y[j] = q.y + bob - Math.abs(q.tilt) * 0.5;
    const w = q.rotY + q.headYaw;
    W[j] = j ? W[j - 1] + wrap(w - W[j - 1]) : w; // açı sarmasız: tam tur dönerken sıçramaz
    P[j] = q.headPitch + q.lean;
    arms[0][j] = q.swingL ?? 0; arms[1][j] = q.armL ?? 0; arms[2][j] = q.swingR ?? 0; arms[3][j] = q.armR ?? 0; if (j && toonBody && arms.some((A) => Math.abs(A[j] - A[0]) > 1e-3)) moving = true;
    if (j && (X[j] !== X[0] || Z[j] !== Z[0] || Y[j] !== Y[0] || W[j] !== W[0] || P[j] !== P[0])) moving = true;
  }
  if (!moving) return null; // kıpırtısız geçmiş: gecikme yok
  // Kolun gecikmesi ve hareketten hemen önceki küçük ters hazırlık (duran kol kalkmadan önce bir an geri çekilir).
  const next = toonBody ? poseBase(C, n, t + 0.17, bpm, cam, true) : null, soon = next && [next.swingL, next.armL, next.swingR, next.armR], armLag = arms.map((A, i) => springLag(A, K_ARM, SEC_DT) - (soon ? 0.16 * clamp((soon[i] ?? 0) - A[1], -1.2, 1.2) * Math.exp(-(((A[0] - A[2]) / 0.12) ** 2)) : 0));
  const lag = (S) => [springLag(S, K_FAST, SEC_DT), springLag(S, K_SLOW, SEC_DT)];
  const x = lag(X), z = lag(Z), sn = Math.sin(rotY + headYaw), cs = Math.cos(rotY + headYaw);
  // f: öne-arkaya, s: yana (başın baktığı yöne göre), y: yukarı-aşağı gecikme (dünya birimi); yaw, pitch: dönüş gecikmesi (radyan).
  return { f: [x[0] * sn + z[0] * cs, x[1] * sn + z[1] * cs], s: [x[0] * cs - z[0] * sn, x[1] * cs - z[1] * sn], y: lag(Y), yaw: lag(W), pitch: lag(P), wx: x[1], wz: z[1], arm: { L: [armLag[0], armLag[1]], R: [armLag[2], armLag[3]] } };
}

/**
 * Bir oyuncunun t anındaki pozu. Saf: yalnız senaryoya, zamana ve (verilirse) o karedeki kameranın konumuna bağlıdır.
 * cam: { x, y, z } — kameraya konuşan oyuncu her karede ona bakar.
 */
export function poseOf(C, n, t, bpm, cam, feet = false /* yalnız patilerin yeri okunacak: sarkan parçaların gecikmesi hesaplanmaz */) {
  const a = C.actors[n], p = poseBase(C, n, t, bpm, cam, false);
  if (!a.isProp && a.spec.kind !== 'model' && a.spec.kind !== 'cutout') {
    // Kol hareketleri iki ayaklıya göre yazılmıştır ve iki üç karede tepeye çıkar. Dört ayaklı aynı hareketi ön patisi ve bütün gövdesiyle (doğrulma) yapar: ağırdır. Kolların
    // açısı zamanda yumuşatılır; pati birkaç karede kalkar, birkaç karede iner. Yumuşatma eylemin dışına biraz taşar: `armAct` kolların hangi eylemden kaldığını söyler, yoksa yakalamanın sonunda
    // eylemi bilmeyen gövde iki kare şahlanıyordu. Sıçrama dışarıdadır: önü çöküşten önce kaldırıyordu.
    if (QUAD_KINDS.includes(a.spec.kind)) { const near = (x) => Math.max(x.t0 - t, t - x.t1), on = a.acts.filter((x) => near(x) < PAW_T).sort((x, y) => near(x) - near(y))[0];
      if (on && on.type !== 'jump' && on.type !== 'hop') { if (near(on) >= 0) p.armAct = on.type; const K = ['armL', 'armR', 'swingL', 'swingR'], s = K.map((k) => (p[k] ?? 0) * 3); for (const [j, w] of [[-2, 1], [-1, 2], [1, 2], [2, 1]]) { const q = poseBase(C, n, t + (j * PAW_T) / 3, bpm, cam, true); K.forEach((k, i) => { s[i] += (q[k] ?? 0) * w; }); } K.forEach((k, i) => { p[k] = s[i] / 9; }); } }
    const S = feet ? null : secondary(C, n, t, bpm, cam, p.rotY, p.headYaw);
    if (S) p.sec = S;
    // Tepe süsü (anten, filiz): yana ve öne-arkaya yaylanır, dururken hafifçe salınır.
    // Ayakta dönüş: basan ayak yerinde kalır. Havadayken (dönerek zıplama, dans) ve otururken ayaklar gövdeyle gider.
    let wt = (1 - (p.sit ?? 0)) * (1 - smoothstep(0, QUAD_KINDS.includes(a.spec.kind) ? 0.95 : 0.5 /* dört ayaklının dönüşte geride kalan patisi yola çıkarken yavaşça bırakılır: 0,5 iken tek karede yerine sıçrıyordu */, p.walk.amount));
    for (const x of a.acts) if ((AIRBORNE.has(x.type) || (x.type === 'dance' && a.spec.kind !== 'person' && !isToon(a))) && t > x.t0 - 0.12 && t < x.t1 + 0.4) wt *= t < x.t0 ? smoothstep(x.t0, x.t0 - 0.12, t) : t < x.t1 ? 0 : smoothstep(x.t1, x.t1 + 0.4, t);
    const seg = hasFeet(a) ? p.walk.feet?.seg : null; if (seg) wt = Math.max(wt, 1 - (p.sit ?? 0)); // açık planla atılan adımlar (sokulma, kapı eşiği): dönüş planın içindedir
    if (plants(a.spec) && (wt > 0 || QUAD_KINDS.includes(a.spec.kind))) {
      const memo = new Map(), at = (q) => { let v = memo.get(q); if (!v) memo.set(q, (v = poseBase(C, n, q, bpm, cam, true))); return v; }, quad = QUAD_KINDS.includes(a.spec.kind);
      // Dört ayaklının gövde açısı yönün dik bir fonksiyonudur (quadCheat): zamanda yumuşatılır ki gövde iki karede savrulmasın.
      const tq = quad && a.shape && isBeast(a.spec) ? turnSlow(a) : 1, cw = 0.31 * tq, cm = Math.ceil(Math.min(tq, 2.4)); // uzun gövdeli hayvanın gövdesi başın çevresinde daha ağır döner: pencere gövde boyuyla genişler
      const ch = (q, m) => { let s = 0, v = at(q - cw); for (let j = -m; j < m; j++) { const u = at(q + ((j + 1) * cw) / m); s += quadCheatMean(v.rotY, v.rotY + wrap(u.rotY - v.rotY)) * (1 - (v.walk.amount + u.walk.amount) / 2) * (m - Math.abs(j + 0.5)); v = u; } return s / (m * m); };
      if (quad) p.walk.cheat = ch(t, 5 * cm);
      // Yürürken ve koşarken gövdenin geçmişi, şimdiden geriye: [faz, o andaki kök yönü − şimdiki, gövdenin köke göre o andaki açısı, …]. Kıvrılan yolda, dönüşünü yolda bitiren ve
      // dururken ya da kalkarken gövdesi başın altında dönen hayvanda basan pati, bastığı andaki yöne göre yerinde kalır (beast.js, character.js → plantHold; her pati kendi basışına bakar).
      if (quad && p.walk.plan && p.walk.amount > 0) {
        const tr = [], N = 18, dt = 0.05, cs = [p.walk.cheat]; let any = Math.abs(cs[0]) > 1e-4; for (let i = 1; i <= N / 2 && !any; i++) any = Math.abs(ch(t - i * 2 * dt, cm)) > 1e-4; // gövde açısı çoğu zaman sıfırdır (yan giden hayvan): önce kabaca bakılır
        if (any) for (let i = 1; i <= N / 2; i++) cs.push(ch(t - i * 2 * dt, 5 * cm)); // şimdiki açıyla (yukarıda) aynı örneklemeyle: kaba örnekleme keskin geçişte patiyi santimlerce kaydırır
        const mv = a.moves.find((m) => t >= m.t0 && t < m.t1), go = mv && !mv.legacy ? mv.t0 + mv.hold * (mv.t1 - mv.t0) : -1e9; for (let j = 1; j <= N; j++) { const v = at(t - j * dt), i = j >> 1, off = v.walk.phase <= p.walk.plan.from && go > t - j * dt && go < t ? at(go) : null /* yola çıkılan an tam okunur: örnekler t ile kaydığı için kalkış yönü kareden kareye değişiyor, basan pati tek karede kayıyordu */, h = off ? (t - go) / dt / 2 : 0; tr.push(v.walk.phase, wrap((off ?? v).rotY - p.rotY), any ? off ? lerp(cs[Math.floor(h)], cs[Math.min(Math.floor(h) + 1, N / 2)], h - Math.floor(h)) : lerp(cs[i], cs[Math.min(i + 1, N / 2)], j / 2 - i) : 0); if (v.walk.phase <= p.walk.plan.from) break; }
        p.walk.trail = tr;
      }
      // Yürürken ve koşarken ayak "eski yönde basmış" sayılmaz: yürüyüşün içine düşen an, yürüyüşün o yandaki ucuna taşınır (şimdi yürüyorsa şimdiye).
      // Yoksa koşu biterken yoldaki dönüş, basan patinin gövdeye göre açısı sanılıyor; pati iki karede o açıya savruluyordu (lint: pop).
      const spans = hasFeet(a) ? planSpans(C, n, t) : [];
      const plantAt = (q, t) => { for (const [, s1] of spans) if (t > s1 - 1e-6 && q < s1 + BODY_LAG) return s1 + BODY_LAG; /* açık planlı adım: gövdenin o sıradaki dönüşünü plan basar, bitince iki ayak da yerindedir; eski dönüşün adımı sonradan atılmaz */ for (const m of a.moves) { if (m.few) continue; const g0 = m.pivot > 0 ? m.te : m.t0; /* yola çıkmadan önce yerinde dönülen pay (pivot) yürüyüş değildir: o sırada basan pati bastığı yönde kalır */ if (m.legacy || q <= g0 || q >= m.t1 + BODY_LAG) continue; return t >= m.t1 ? m.t1 + BODY_LAG : t <= g0 ? g0 : g0 + (t - g0) * smoothstep(0.3, 0.7, (t - g0) / (m.t1 - g0)) /* yola çıkarken basan pati, yola çıkılan andaki yönünü korur ve yalnız wt ile bırakılır: t'ye bir karede geçince hızlı dönüşün son payı kadar kayıyordu */; } return q; }, held = (q) => plantAt(q, t);
      const T = seg ? planTurn(a, p.walk.feet, t, (q) => at(q).rotY, plantAt) : wt > 0 && turnSteps((q) => at(held(q) - BODY_LAG).rotY, t, p.rotY, quad ? (q) => (q === t ? p.walk.cheat : ch(q, 3 * cm)) : null, a.spec.kind === 'person' ? 0.52 : isToon(a) ? 0.52 : tq > 1 ? 0.44 * Math.min(1.5, tq ** 0.3) /* ağır hayvan yerinde dönerken adımını acele etmez: inekte pati bir karede bilek boyunca kalkıyordu */ : null, a.grid, a.grid && ((i) => stepPlace(a, i, t, p.rotY, held))); // insan ayakta dönerken adımını acele etmez
      const wa = quad && wt > 0 && wt < 1 && at(t + 0.04).walk.amount > p.walk.amount ? smoothstep(0, 0.5, p.walk.amount) : 0; // yalnız yola çıkarken: dururken aynı pay patiyi boşuna kaldırıyordu
      const tf = T && !T.s ? smoothstep(0.001, 0.006, Math.max(Math.abs(T.d[0]), Math.abs(T.d[1]), T.k[0], T.k[1], quad ? Math.max(...T.c.map((v) => Math.abs(v - (p.walk.cheat ?? 0)))) : 0)) : T ? 1 : 0; /* dönüş biterken değerler eşiğin (motion.js → turnSteps: 0,001) çevresinde gezinir, kayıt bir karede var bir karede yoktur: değerler eşikte sıfırdan başlar, var olmasıyla olmaması aynı pozu verir */
      if (T) p.walk.turn = { d: T.d.map((v) => v * wt * tf), k: T.k.map((v, i) => Math.max(v * wt * tf, quad && tq > 1 /* uzun gövdeliler: kısa hayvanın (tavşan) patisi zaten yerine kayar */ ? 4 * wa * (1 - wa) * (1 - (p.sit ?? 0)) * clamp(tq - 1) * clamp(Math.abs(T.d[i]) / 0.2) : 0)) /* dönüşü bitmeden yola çıkan hayvanın geride kalan patisi sürünmez, kalkıp yerine basar */, c: T.c.map((v) => lerp(p.walk.cheat ?? 0, v, wt * tf)), ...(T.s && { s: T.s.map((v) => v.map((x) => x * wt)), u: T.u, m: T.m.map((v) => v * wt) }) };
      if (a.spec.kind === 'person' && wt > 0) { p.walk.lead = clamp(wrap(at(t + 0.14).rotY - p.rotY), -0.3, 0.3) * wt; const hl = clamp(wrap(at(t + 0.26).rotY - p.rotY), -0.45, 0.45) * wt, h0 = p.headYaw ?? 0; p.headYaw = hl * h0 >= 0 ? (Math.abs(hl) > Math.abs(h0) ? hl : h0) : h0 + hl; /* baş hepsinden önce döner: gideceği yöne önce bakar. Bakışın kendi payıyla toplanmaz (hedefi aşmasın): büyük olanı geçerlidir */ } // ayakta dönen: omuzlar kalçadan önce döner (gövdenin az sonraki yönüne bakar); baş onlardan da öndedir (bkz. person-body.js)
    }
    p.topper = 0.035 * Math.sin(t * 2.1 + a.seed) + (S ? clamp(-S.s[0] * 3.2 - S.yaw[0] * 1.2, -0.7, 0.7) : 0);
  }
  // Eşya: tutulduğu ele ya da bırakıldığı yere 0,35 sn'de süzülür.
  let carried = null, was = null, off = 0; // was: önceki olaydaki taşıyan (dünyada: eşyanın eski yeri kimin zeminine göre)
  // carried: önceki olayda eşyayı taşıyan dört ayaklı (varsa)
  for (const e of a.attach) {
    if (t < e.t) break;
    let tx, ty, tz, by = null, sipA = 0;
    // Çizgi karakterin yere koyduğu eşya değme anında zaten yerindedir (döngüden sonraki iniş): bırakış oradan başlar, elden değil.
    if (!e.to && e.glide && e.act?.type === 'put' && was && !carried && C.actors[was]?.spec.kind !== 'person') { p.x = e.at[0]; p.y = 0; p.z = e.at[1]; was = null; }
    const at = { x: p.x, y: p.y, z: p.z };
    if (e.to) {
      const h = poseOf(C, e.to, t, bpm, cam), hs = C.actors[e.to].spec, sc = hs.scale ?? 1, blob = hs.kind === 'blob';
      // Eller kolun ucundadır: eşya kolun açısını izler (fırlatmadan önce başın üstüne kalkar, uzatırken öne gider).
      const hands = CHARACTER_KINDS.includes(hs.kind ?? 'robot') && !QUAD_KINDS.includes(hs.kind), sw = hands ? clamp(-((h.swingL ?? 0) + (h.swingR ?? 0)) / 2, 0.5, 2.7) : 1.15, T = h.tote, sh = T ? lerp(sw, 1.15, T.k) : sw; // T: sarılırken eşya yana alınır (toonHug)
      const Lr = blob ? 0.657 : 0.745, reach = Lr * Math.sin(sh) * sc, lift = (blob ? 0.69 : a.spec.kind === 'ball' ? 0.964 : 1.084) - Lr * Math.cos(sh);
      tx = h.x + Math.sin(h.rotY) * reach; tz = h.z + Math.cos(h.rotY) * reach;
      ty = h.y + lift * sc;
      if (h.act?.type === 'eat' && !QUAD_KINDS.includes(hs.kind)) { const hh = C.heights?.[e.to] ?? 2.2 * sc, r0 = (blob ? 0.6 : 0.68) * sc; ty = lerp(h.y + (blob ? 0.42 : a.spec.kind === 'ball' ? 0.66 : 0.78) * sc, h.y + hh * (FOOD_BITE[a.spec.kind] ? 0.6 : 0.56) - (FOOD_BITE[a.spec.kind] ?? 0) * (a.spec.scale ?? 1), h.act.env); tx = lerp(h.x + Math.sin(h.rotY) * r0, h.x + Math.sin(h.rotY) * r0 * 0.94, h.act.env); tz = lerp(h.z + Math.cos(h.rotY) * r0, h.z + Math.cos(h.rotY) * r0 * 0.94, h.act.env); } // yerken eşya ağza yaklaşır
      // Taşıyanın adım zıplaması: eşya ellerle birlikte inip kalkar, kollardan kopmaz. Gövdenin ezilip uzaması da eşyayı taşır.
      const wk = h.walk ?? {}, bob = (wk.amount ?? 0) * (wk.F != null ? (wk.run ? 0.05 : 0.035) * Math.sin(2 * Math.PI * (wk.phase / Math.PI + (wk.duty ?? 0.5) - 0.37)) - 0.03 : Math.abs(Math.sin(wk.phase ?? 0)) * 0.07);
      if (hands && !e.carry && CUP_ARMS[a.spec.kind] != null) { const r1 = (a.spec.kind === 'tray' ? 0.62 : 0.54) * sc * Math.sin(sw) / Math.sin(1.15); tx = h.x + Math.sin(h.rotY) * r1; tz = h.z + Math.cos(h.rotY) * r1; ty = h.y + (blob ? 0.74 : 1.16 - 0.45 * Math.cos(sw)) * sc - (C.grips?.[a.name] ?? 0.05) * Math.cos(HELD_TIP[a.spec.kind] ?? 0); } // eller birleşik: eşya kavrama yerinden elde
      if (hands && a.spec.kind === 'cup' && h.act?.type === 'eat' && h.act.eat) { // içerken: bardağın ağız kenarı ağza gelir, bardak içene doğru yatar (yudumda daha çok)
        const E = h.act.eat, hh = C.heights?.[e.to] ?? 2.2 * sc, g2 = C.grips?.[a.name] ?? 0.17, k = smoothstep(0.1, 1, E.r), d = (blob ? 0.50 : 0.56) * sc + g2 * (0.8 * Math.cos(sipA = 0.28 * E.r + 0.42 * E.tip) + 2 * Math.sin(sipA));
        tx = lerp(tx, h.x + Math.sin(h.rotY) * d, k); tz = lerp(tz, h.z + Math.cos(h.rotY) * d, k); ty = lerp(ty, h.y + hh * (blob ? 0.63 : hs.kind === 'bird' ? 0.645 : 0.655) - g2 * (2 * Math.cos(sipA) - 0.8 * Math.sin(sipA)), k);
      }
      if (hands && !e.carry) ty = h.y + (ty - h.y) * (h.squash ?? 1) + bob * sc;
      if (e.carry && !QUAD_KINDS.includes(hs.kind)) { // kucakta: gövdeye yakın, göbek hizasında; adımlarla birlikte sallanır
        const r2 = (blob ? 0.5 : 0.52) * sc;
        tx = h.x + Math.sin(h.rotY) * r2; tz = h.z + Math.cos(h.rotY) * r2; ty = h.y + ((blob ? 0.3 : hs.kind === 'bird' ? 0.42 : 0.6) + bob) * sc;
      }
      if (QUAD_KINDS.includes(hs.kind)) { // yaklaşık yer (ağzın önü); sahnede gerçek ağız ya da sırt noktası kullanılır (p.carry)
        const hh = C.heights?.[e.to] ?? 1.4 * sc; tx = h.x + Math.sin(h.rotY) * hh * 0.8; tz = h.z + Math.cos(h.rotY) * hh * 0.8; ty = h.y + hh * 0.3;
        if (CARRY_MODE[a.spec.kind]) by = { by: e.to, mode: CARRY_MODE[a.spec.kind] };
      }
      // İskeletli model: eşya ellerin (dört ayaklı modelde ağzın ya da sırtın) o karedeki gerçek yerine oturur; yukarıdaki yer yaklaşıktır.
      if (hs.kind === 'model' && a.spec.kind !== 'balloon' && !RAISED.has(a.spec.kind)) by = { by: e.to, mode: modelQuad(hs) ? CARRY_MODE[a.spec.kind] ?? 'mouth' : 'hands' };
      if (hs.kind === 'person') by = { by: e.to, mode: a.spec.kind === 'balloon' || RAISED.has(a.spec.kind) ? 'left' : e.carry ? 'carry' : 'hands' }; // insan: gerçek el
      if (a.spec.kind === 'balloon') { // sol elin ucunda, yüzü kapatmadan
        const ry = h.rotY + (h.sec && hs.kind !== 'model' && hs.kind !== 'person' ? h.sec.yaw[1] : 0); // ipin ucundaki balon gövdenin dönüşünü de gecikmeyle izler (ağır yay): duran ve hemen dönen oyuncunun elinde öne savrulurken tek karede geri fırlamaz
        tx = h.x + Math.cos(ry) * 0.98 * sc; tz = h.z - Math.sin(ry) * 0.98 * sc; ty = h.y + (1.42 + (hs.kind === 'model' ? 0 : bob)) * sc;
      }
      if (RAISED.has(a.spec.kind)) { // sol elde, önde: sap elin hizasında, tepesi başın üstünde kalır
        const side = 0.5 * sc, fwd = 0.42 * sc;
        tx = h.x + Math.cos(h.rotY) * side + Math.sin(h.rotY) * fwd; tz = h.z - Math.sin(h.rotY) * side + Math.cos(h.rotY) * fwd;
        ty = h.y + Math.max(0.7 * sc, (C.heights?.[e.to] ?? 1.8) - (a.spec.kind === 'umbrella' ? 1.0 : 1.25)) + (hs.kind === 'model' ? 0 : bob * sc);
        ty *= 1 - Math.min(1, Math.abs(h.tilt ?? 0) / 1.5 + Math.max(0, -(h.lean ?? 0)) / 1.45) * 0.85; // taşıyan düşerse eşya da iner
        p.rotY += wrap(h.rotY - p.rotY) * io((t - e.t) / 0.35);
      }
      if (T && !by) { const c = Math.cos(h.rotY), q = Math.sin(h.rotY), x = h.x + (T.x * c + T.z * q) * sc, z = h.z + (T.z * c - T.x * q) * sc, k1 = T.low ? T.k : 1; tx = lerp(tx, x, k1); tz = lerp(tz, z, k1); }
      // Tutulan eşya gövdeyi gecikmeyle izler (ağır yay): hızlanınca geride kalır, durunca öne sallanıp oturur. Balon daha çok savrulur.
      if (h.sec && !by) { const g = a.spec.kind === 'balloon' ? 1.5 : e.carry ? 0.25 : 0.5; tx += h.sec.wx * g; tz += h.sec.wz * g; ty += clamp(h.sec.y[1] * g * 0.6, -0.12, 0.12); }
      if (!h.visible) p.visible = false;
      if (HELD_TIP[a.spec.kind] && !by) p.tip = { a: HELD_TIP[a.spec.kind] * io((t - e.t) / 0.35), yaw: h.rotY };
      if (sipA && !by) p.tip = { a: sipA, yaw: h.rotY };
      if (a.spec.kind === 'book') p.open = io((t - e.t - 0.2) / 0.5) * (e.carry ? 0 : 1);
    } else { if (p.open) p.open *= 1 - io((t - e.t) / 0.2); if (p.tip) p.tip.a *= 1 - io((t - e.t) / 0.3); tx = e.at[0]; ty = 0; tz = e.at[1]; }
    const k = e.flight ? clamp((t - e.t) / e.flight) : e.fall ? 1 - (1 - clamp((t - e.t) / e.fall)) ** 2 : io((t - e.t) / (e.glide ?? 0.35)), ky = e.fall ? clamp((t - e.t) / e.fall) ** 2 : k; // düşen eşya hızlanır
    if (e.to && e.turn) off += flip(a.spec.kind) ? 0 : Math.PI; if (!e.to) off = 0;
    p.x = lerp(p.x, tx, k); p.y = lerp(p.y, ty, ky) + (e.arc ?? 0) * 4 * k * (1 - k); p.z = lerp(p.z, tz, k);
    p.carry = by || carried ? { to: by && { ...by, off }, from: carried, at, end: { x: tx, y: ty, z: tz }, k, ky, kr: io((t - e.t) / 0.5), lift: (e.arc ?? 0) * 4 * k * (1 - k) } : null;
    if (C.inWorld) p.rig = { from: was, to: e.to ?? null, at, end: { x: tx, y: ty, z: tz }, k, ky, lift: (e.arc ?? 0) * 4 * k * (1 - k) };
    carried = by && { ...by, off }; was = e.to ?? null;
    if (e.flight && k < 1) p.walk = { phase: k * 9, amount: 0 };
    else if (e.to) p.walk = { phase: 0, amount: 0 };
  }
  // Çizgi karakter eşyayı bırakırken eğilir ama eli yere inmez: eşya, değme anına kadar tutulduğu yerden konacağı yere kendisi iner.
  // Değme anında tam yerindedir: bırakılırken tek karede sıçramaz (insan elini oraya uzatır: reachTo; ağızda taşıyan burnunu indirir).
  if (was && !carried && (!p.carry || !p.carry.to && p.carry.k >= 1)) { // (insandan ya da hayvandan alınmış eşyanın eski kaydı bitmişse engel değildir: eşya konurken tek karede yere sıçrıyordu)
    const put = a.attach.find((e) => e.t > t && !e.to && e.glide && e.act?.type === 'put' && t > e.act.t0);
    if (put && C.actors[was]?.spec.kind !== 'person') { p.carry = null; const k = smoothstep(lerp(put.act.t0, put.t, 0.2), put.t, t); p.x = lerp(p.x, put.at[0], k); p.y = lerp(p.y, 0, k); p.z = lerp(p.z, put.at[1], k); if (p.tip) p.tip.a *= 1 - k; if (p.rig) p.rig.put = { x: put.at[0], z: put.at[1], k }; }
  }
  return p;
}

/** Yüzü olan eşya (kitap, telefon, mektup) el değiştirince yeni sahibine döner; ötekiler (fincan, kemik) olduğu gibi kalır. */
const flip = (kind) => ['book', 'phone', 'letter', 'toy', 'sign'].includes(kind);
const RAISED = new Set(['umbrella', 'sign']); // tek elde yukarıda taşınan eşyalar

// ── Kamera ──
const SHOTS = {
  wide: { frame: 'all', pad: 2.0, fill: 1.75, fov: 34, elev: 9 },
  high: { frame: 'all', pad: 2.4, fill: 2.0, fov: 34, elev: 34 },
  two: { frame: 'group', pad: 1.1, fill: 1.7, fov: 30, elev: 5 },
  full: { frame: 'group', pad: 1.3, fill: 1.75, fov: 30, elev: 5 },
  medium: { frame: 'one', from: 0.12, to: 1.14, fov: 28, elev: 3, follow: 0.5 },
  close: { frame: 'one', from: 0.36, to: 1.16, fov: 26, elev: 1, follow: 0.6 },
  low: { frame: 'group', pad: 1.0, fill: 1.45, fov: 38, elev: -14 },
  // Omuz üstü: ilk oyuncunun arkasından ikinciye bakar.
  over: { frame: 'over', fov: 30, elev: 0 },
  // İzleme: kamera yürüyenin yanında, onunla aynı hızda gider; kadraj çekim boyunca aynı kalır, gidilen yönde boşluk bırakılır.
  track: { frame: 'track', pad: 0.9, fill: 1.5, fov: 30, elev: 4, push: 0, orbit: 0, follow: 0.5, lead: 0.2 },
};

function parseShot(s, names) {
  if (typeof s === 'object') { const B = SHOTS[s.type ?? 'full'], focus = s.focus != null ? [].concat(s.focus) : undefined; return { ...B, ...s, ...(focus && { focus }), on: s.on ? [].concat(s.on) : focus && B.frame !== 'all' && B.frame !== 'track' ? focus : names }; }
  const [type, who] = s.split(':');
  const base = SHOTS[type] ?? SHOTS.wide;
  return { ...base, type, on: who ? who.split(',') : base.frame === 'all' ? names : base.frame === 'one' ? names.slice(0, 1) : names };
}

const _v = new THREE.Vector3();
const FIT = 0.94; // grup, kadraj yarı genişliğinin en çok bu kadarını doldurur (kalanı kenar payı ve çekim içi yaklaşma)
/**
 * Grubu yatayda kadraja sığdıran en yakın kamera uzaklığı ve bakış noktasının yana kayması. Saf.
 * P: [{ x, z, h, r }] (r: yarı en), (cx, cy, cz): bakış noktası, az/el: kamera yönü, dist: bundan yakına gelinmez,
 * T: tan(yarı görüş açısı) × en-boy × pay. Her nokta için |yanal − kayma| ≤ (dist − kameraya yakınlık) × T aranır;
 * bu, dist ve kayma için doğrusal eşitsizliklerdir: en küçük dist kapalı biçimde bulunur. Döner: { dist, shift }.
 */
export function fitGroup(P, cx, cy, cz, az, el, dist, T) {
  let shift = 0;
  if (!P.length) return { dist, shift };
  const ca = Math.cos(az), sa = Math.sin(az);
  for (let pass = 0; pass < 3; pass++) { // alçak çekimde kamera yere değmesin diye kaldırılır: yön uzaklığa bağlıdır, birkaç turda oturur
    const ny0 = Math.max(0.15, cy + Math.sin(el) * dist) - cy, nh = Math.cos(el) * dist, nl = Math.hypot(ny0, nh) || 1, ny = ny0 / nl, nk = nh / nl;
    let R = -Infinity, L = Infinity;
    for (const p of P) {
      const a = (p.x - cx) * ca - (p.z - cz) * sa, f = ((p.x - cx) * sa + (p.z - cz) * ca) * nk; // yanal konum, kameraya doğru yatay pay
      const d = f + Math.max(-cy * ny, (p.h - cy) * ny) + p.r; // kameraya en yakın noktası (ayak ya da baş, artı yarı en)
      R = Math.max(R, a + p.r + d * T); L = Math.min(L, a - p.r - d * T);
    }
    const need = (R - L) / (2 * T);
    if (need > dist) dist = need;
    shift = Math.min(Math.max(0, R - dist * T), L + dist * T);
    if (need <= dist && pass) break;
  }
  return { dist, shift };
}
/**
 * Çekimin t anındaki kamerası. Bir öncekiyle neredeyse aynı kadraj kesilmez: kamera öncekinin yerinden yumuşakça süzülür (shot.glide: { from: önceki
 * çekim, dur }). Kesilseydi görüntü yerinde sıçrardı.
 */
/** Başlığın ekrandaki yeri: [x0, y0, x1, y1] (−1…1). sub: alt satır da içinde. */
function titleBand(T, aspect, sub = false) { const size = titleSize(T.text, aspect), bases = titleBases(T.text, size, aspect), w = Math.min(1, (longest(titleRows(T.text)) * size * 0.36) / aspect); return [-w, bases.at(-1) - (sub && T.sub ? size * 0.8 : 0), w, bases[0] + size * 0.75]; }
function aimCamera(cam, shot, C, heights, t, aspect) {
  const G = shot.glide, k = G ? clamp((t - shot.t) / G.dur) : 1;
  if (k >= 1) { aimSteady(cam, shot, C, heights, t, aspect); cam.userData.rack = shot.focus ? lensOf(cam, shot, C, heights, t) : null; shakeCamera(cam, C, t); cam.updateProjectionMatrix(); return; }
  aimSteady(cam, G.from, C, heights, t, aspect);
  const racked = shot.focus || G.from.focus, L0 = racked && lensOf(cam, G.from, C, heights, t);
  const p = cam.position.clone(), q = cam.quaternion.clone(), f = cam.fov, d = cam.userData.focus, e = cam.userData.eye, s = k * k * k * (k * (k * 6 - 15) + 10);
  aimSteady(cam, shot, C, heights, t, aspect);
  const L1 = racked && lensOf(cam, shot, C, heights, t); cam.userData.rack = racked ? Object.fromEntries(Object.keys(L1).map((q) => [q, lerp(L0[q], L1[q], s)])) : null;
  cam.position.lerpVectors(p, cam.position, s); cam.quaternion.slerpQuaternions(q, cam.quaternion.clone(), s); cam.fov = lerp(f, cam.fov, s);
  const E = cam.userData.eye; cam.userData.focus = lerp(d, cam.userData.focus, s); cam.userData.eye = { ...E, x: lerp(e.x, E.x, s), y: lerp(e.y, E.y, s), z: lerp(e.z, E.z, s) };
  shakeCamera(cam, C, t); cam.updateProjectionMatrix();
}
/**
 * Çekimin t anındaki netliği (birim): { focus, range, sharp, amount }. Kamera yerleştikten sonra, sarsıntıdan önce çağrılır; uzaklıklar bakış yönündeki
 * derinliktir (derinlik dokusu gibi). `focus: [a, b]`: netlik shot.rackAt anında a'dan b'ye kayar; bulanıklık ikisinin arasındaki derinliğe göre
 * ölçeklenir, yoksa birkaç adım arkadaki kişi de net kalırdı. Zamanın kapalı fonksiyonu.
 */
function lensOf(cam, shot, C, heights, t) {
  if (!shot.focus) return { focus: cam.userData.focus, range: cam.userData.focus * 1.5, sharp: 0, amount: cam.userData.tight ? 1 : 0 };
  const dir = cam.getWorldDirection(new THREE.Vector3()), [a, b] = shot.focus, depth = (n) => {
    const h = heights[n] ?? 1.8, q = C.actors[n].isProp ? propLift(C, n, t) : followed(C, n, t);
    return Math.max(0.2, (q.x - cam.position.x) * dir.x + (groundAt(C, q.x, q.z) + (q.up ?? 0) + h * 0.8 - (q.low ?? 0) - cam.position.y) * dir.y + (q.z - cam.position.z) * dir.z);
  };
  const d0 = depth(a), d1 = b ? depth(b) : d0, k = b ? io((t - shot.rackAt) / RACK) : 0, focus = lerp(d0, d1, k), sharp = lerp(C.radii?.[a] ?? 0.5, C.radii?.[b ?? a] ?? 0.5, k) * 0.7;
  return { focus, sharp, range: b ? Math.max(0.5, Math.abs(d1 - d0) - sharp) : focus * 0.4, amount: 1 };
}
/** Yürüyen bir grubu çeken kamera: kadraj ±0,5 sn'lik pencerede ortalanır. Sığdırma, en kenardaki kişi değişince yön değiştirir; ortalama bu köşeleri yuvarlar. */
const STEP = 0.065;
/**
 * Örnekler t'ye göre değil, filmin başına göre durur; ağırlık t ile sürekli değişir. Örnekler t ile birlikte kaysaydı koşmaya başlayan birinin ya da yön
 * değiştiren sığdırmanın köşesi pencerenin her örneğinden ayrı ayrı geçer, kamera üç dört karede bir ince ince sarsılırdı. Çan ağırlıkların toplamı her t'de birdir. Saf.
 */
function steadyAt(t, wide) {
  const h = STEP * wide, i0 = Math.ceil(t / h - 9), out = [];
  for (let i = i0; i < t / h + 9; i++) { const x = i - t / h; if (Math.abs(x) < 9) out.push([i * h, (1 + Math.cos((x / 9) * Math.PI)) / 18]); }
  return out;
}
function aimSteady(cam, shot, C, heights, t, aspect) {
  aimShot(cam, shot, C, heights, t, aspect);
  if (shot.frame !== 'all' && shot.frame !== 'group') return;
  // Ortalama yalnız biri yürürken (oturur, yatarken) gerekir. Açılıp kapanması bir anda olmaz: pencerenin kenarında 0,4 sn'de söner; yoksa
  // o sırada başka bir şey kadrajı değiştiriyorsa (yere uzanan biri) ortalamalı ile ortalamasız kamera arasındaki fark tek karede sıçrardı.
  const win = aspect < 1.05 ? 1.1 : 0.55, edge = (gap) => 1 - smoothstep(0, 0.4, gap); let mix = 0;
  for (const n of shot.on) { const q = C.actors[n]; if (!q) continue;
    for (const m of q.moves) mix = Math.max(mix, edge(Math.max(m.t0 - win - t, t - m.t1 - win)));
    if (q.sits.some(([s]) => Math.abs(t - s - 0.4) < 1.3 * (aspect < 1.05 ? 1.5 : 1)) || q.naps?.some((b) => Math.min(Math.abs(t - b.t0), Math.abs(t - b.t1)) < 1.6)) mix = 1; }
  if (mix <= 0) return;
  const raw = mix < 1 && { p: cam.position.clone(), q: cam.quaternion.clone(), f: cam.userData.focus, fov: cam.fov };
  const x = new THREE.Vector3(), a = new THREE.Vector3(), d = new THREE.Vector3(), one = cam.fov; let focus = 0, fov = 0;
  for (const [g, w] of steadyAt(t, aspect < 1.05 ? 2 : 1)) { aimShot(cam, shot, C, heights, Math.max(C.start, g), aspect); const f = cam.userData.focus; cam.getWorldDirection(d); x.addScaledVector(cam.position, w); a.addScaledVector(d, w); focus += f * w; fov += cam.fov * w; } if (Math.abs(fov - one) > 1e-6) { cam.fov = fov; cam.updateProjectionMatrix(); } // dar kadrajda kamera yakındır: daha uzun ortalama
  cam.position.copy(x); cam.lookAt(a.add(x)); cam.userData.focus = focus;
  if (raw) { cam.position.lerpVectors(raw.p, cam.position, mix); cam.quaternion.slerpQuaternions(raw.q, cam.quaternion.clone(), mix); cam.userData.focus = lerp(raw.f, focus, mix); if (Math.abs(cam.fov - raw.fov) > 1e-6) { cam.fov = lerp(raw.fov, cam.fov, mix); cam.updateProjectionMatrix(); } }
  cam.userData.eye = { x: cam.position.x, y: cam.position.y, z: cam.position.z, shot };
}
/** Kameranın izlediği yer: oyuncunun yeri ±0,35 sn'lik bir pencerede ortalanır. Oyuncu birden koşar ya da durur, kamera yumuşakça yetişir. Saf. */
const FOLLOW = [[-0.35, 0.05], [-0.23, 0.12], [-0.115, 0.2], [0, 0.26], [0.115, 0.2], [0.23, 0.12], [0.35, 0.05]];
function followed(C, n, t, head) {
  const q = spot(C, n, t, head), a = C.actors[n];
  if (!a.moves.some((m) => t > m.t0 - 0.4 && t < m.t1 + 0.4) && !a.sits.length && !a.naps?.length) return q;
  let x = 0, z = 0, low = 0; for (const [d, w] of FOLLOW) { const p = d ? spot(C, n, Math.max(C.start, t + d), head) : q; x += p.x * w; z += p.z * w; low += (p.low ?? 0) * w; }
  return { ...q, x, z, ...(low && { low }) };
}
/** Yakın çekilen eşyanın zeminden yüksekliği: eldeyse tutanın elleri, değilse üstünde durduğu masa. */
function propLift(C, n, t) {
  const a = C.actors[n]; let to = null; for (const e of a.attach) if (e.t <= t + 1e-6) to = e.to; const h = to && C.actors[to];
  if (h) { const q = spot(C, to, t), y = poseYaw(C, to, t), f = h.shape ? h.shape.nose : 0.13 * tall(C, to); if (h.spec.kind === 'person') { const H = tall(C, to), low = q.low ?? 0, mode = [...h.holds].reverse().find((e) => e[0] <= t + 1e-6)?.[2]; return { x: q.x + Math.sin(y) * 0.15 * H, z: q.z + Math.cos(y) * 0.15 * H, up: 0, at: 0.65 * H - low * 0.8, held: H }; } // insanın elindeki eşya: kadrajın ortası elin yüksekliğidir (göğsün altı), yüz değil
    return { x: q.x + Math.sin(y) * f, z: q.z + Math.cos(y) * f, up: Math.max(0, comfort(C, to, t).y - (C.heights?.[n] ?? 0.4) / 2), held: tall(C, to) }; }
  const q = locate(a, t); return { x: q.x, z: q.z, up: C.restAt?.(q.x, q.z) ?? 0, held: 0 };
}
/** Gerçekçi hayvanın yakın çekiminde başın kapladığı yer: { c: orta, e: en-boy-derinlik }, çekim başına bir kez ölçülür (başın gerçek duruşları). Yemek yerken (eat) ayrı bir aralık: ağız ve yerdeki yiyecek. */
function headRange(C, shot, sn) {
  if (shot.hb !== undefined) return shot.hb;
  const n = shot.on[0], eat = (C.actors[n]?.acts ?? []).find((x) => x.type === 'eat' && x.at /* yalnız yerden yerken: ağzında tuttuğunu yiyen hayvanın başı yere inmez, kadraj başta kalır (yere açılan kutu başı küçültüyor, kamerayı çekim içinde oynatıyordu) */ && x.t0 < shot.t1 - 0.05 && x.t1 > shot.t + 0.05), end = Math.min(shot.t1, shot.t + 30);
  const span = (a, b, skip) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let m = 0; for (let i = 0; i < 9; i++) { const ts = lerp(a, b, (i + 0.5) / 9); if (skip && ts > skip.t0 && ts < skip.t1) continue; m++; for (const q of sn.at(poseOf(C, n, ts))) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } } return m ? { lo, hi } : null; }, box = (S) => ({ c: S.lo.map((v, k) => (v + S.hi[k]) / 2), e: S.lo.map((v, k) => S.hi[k] - v) });
  try { const T1 = eat && eat.t1 - (eat.tw ? eat.tb - 0.35 : 0), rk = eat?.tw ? 1.9 : 1 /* yatarak kemiren daha erken ve daha uzun sürede kalkar: kadrajın dönüşü de o kadar uzar */, e0 = eat && Math.min(Math.max(lerp(eat.t0, T1, 0.4), (eat.tc ?? eat.t0) + 0.15), T1 - 0.1 - 0.9 * rk), e1 = eat && Math.max(e0 + 0.1, T1 - 0.9 * rk), E = eat && span(e0, e1); /* yalnız başın yiyecekte olduğu süre: yaklaşma ve doğrulma kutuyu geriye çekmez (dikey kadrajda yüz dışarıda kalıyordu) */ if (E) E.lo[1] = Math.min(E.lo[1], 0); /* yiyecek yerdedir */ const R = span(shot.t, end, eat && { t0: Math.min(e0, eat.tc ?? e0) - 0.3, t1: eat.t1 - 0.35 }) ?? (eat && span(eat.t1 - 0.3, eat.t1)) ?? E; /* yemekten sonra baş kalkar: çekimin geri kalanı o başı kadraja alır (yiyeceğin kutusunda kalınca baş üstten kesiliyordu) */ const U = E && box({ lo: R.lo.map((v, k) => Math.min(v, E.lo[k])), hi: R.hi.map((v, k) => Math.max(v, E.hi[k])) }); const post = eat && span(eat.t1 - (eat.tw ? eat.tb + 0.7 : 0.3) /* yatmış hayvanın kalkışı uzundur: doğrulan baş da bu kutudadır */, Math.max(eat.t1 + 0.05, end)), PB = post && box(post); /* yemekten sonrası: yalnız kalkmış baş (yaklaşma yolu kadrajı açmaz) */ return (shot.hb = { ...box(R), eat: E && { ...box(E), pc: PB?.c, pe: PB?.e, uc: U.c, ue: U.e, t0: eat.tw ?? eat.t0, a0: eat.t0, rk, t1: T1, tc: eat.tc ?? eat.t0, yaw: eat.at ? (() => { const b = bodyAt(C.actors[n], eat.t0); return Math.atan2(eat.at[0] - b.x, eat.at[1] - b.z); })() : null } }); } catch { return (shot.hb = null); }
}
function aimShot(cam, shot, C, heights, t, aspect) {
  const u = clamp((t - shot.t) / Math.max(0.01, shot.t1 - shot.t)), tan = Math.tan(THREE.MathUtils.degToRad(shot.fov) / 2);
  const track = shot.frame === 'track', P = shot.on.filter((n) => C.actors[n]).map((n) => { const q = shot.frame === 'one' || shot.frame === 'over' || track ? followed(C, n, t, 1) : spot(C, n, t, 0.5); return { ...q, h: heights[n] - (q.low ?? 0), r: C.radii?.[n] ?? 0.5 }; });
  // Grup çekiminde kapıyı açan ya da kapatan eşiğe adım atar: eşik çekim boyunca kadrajın içinde sayılır (kamera adımla oynamaz, dikey kadrajda da kapı görünür).
  if (C.doorMoves?.length && shot.frame !== 'one' && shot.frame !== 'over' && !track) for (const n of shot.on) for (const x of C.actors[n]?.acts ?? []) if (x.type === 'door' && x.t0 < shot.t1 && x.t1 > shot.t && C.doors?.[x.arg.door]) { const S = doorSpots(C.doors[x.arg.door]).sill; P.push({ x: S[0], z: S[1], h: heights[n], r: C.radii?.[n] ?? 0.5 }); }
  // Dünyada zemin düz değildir: her oyuncunun ayağı g yüksekliğindedir, kadraj ortalama zemine (gm) göre kurulur.
  const L1 = shot.frame === 'one' && P.length && C.actors[shot.on.find((n) => C.actors[n])].isProp ? propLift(C, shot.on.find((n) => C.actors[n]), t) : null; if (L1) { P[0].x = L1.x; P[0].z = L1.z; if (L1.held) P[0].h = Math.max(P[0].h, (L1.at != null ? 0.46 : 0.3) * L1.held); }
  const sn = shot.frame === 'one' && shot.from >= 0.3 && !L1 && P.length === 1 && shot.on.length === 1 ? C.snouts?.[shot.on[0]] : null, hr = sn?.at ? headRange(C, shot, sn) : null, E = hr?.eat, cutIn = E && E.t0 - shot.t < 0.4 && E.tc - E.t0 < 0.7 /* çekim yemekle açılıyorsa kadraj baştan yiyecektedir: baş yukarıdan girer */, side = E && (cutIn || E.a0 - shot.t < 0.4) /* çekim yemekle açılıyorsa (yaklaşma dahil) açı baştan sona yandandır: kamera çekim içinde öne arkaya dönmez */, ek = E ? (cutIn ? 1 : smoothstep(0, 1, (t - Math.max(E.t0 + 0.1, E.tc - 0.95)) / 1.1)) * (1 - smoothstep(0, 1, (t - E.t1 + 0.85 * E.rk) / (0.7 * E.rk))) /* yumuşak basamak: üçüncü derece hızlanma ortada iki kat hızlıdır, kamera sıçrar gibi olur */ : 0, er = E ? 1 - ek : 1 /* kadraj başla birlikte tek yönde iner ve kalkar: arada geniş bir kutuya açılıp yeniden daralmaz (çekim içinde ileri geri gidiyordu) */ /* kadraj başla birlikte kalkar: baş kalkarken kamera yiyecekte kalmaz */, eu = 0, w2 = E?.pc ? smoothstep(-0.4, 0.4, t - (Math.max(E.t0 + 0.1, E.tc - 0.95) + 1.1 + E.t1 - 0.85 * E.rk) / 2) : 0 /* inişle kalkışın ortasında, kadraj yiyecekteyken; yumuşak geçer: kısa yemekte kamera o anda sıçramaz */, hr1 = w2 > 0 ? { c: hr.c.map((v, k) => lerp(v, E.pc[k], w2)), e: hr.e.map((v, k) => lerp(v, E.pe[k], w2)) } : hr, hb = hr && (E ? { c: hr1.c.map((v, k) => er * v + ek * E.c[k] + eu * E.uc[k]), e: hr1.e.map((v, k) => er * v + ek * E.e[k] + eu * E.ue[k]) } : hr); /* yemek: baş inerken ve kalkarken kadraj iki yeri birden alır, arada ağza ve yiyeceğe iner */ if (hb) { P[0].x = hb.c[0]; P[0].z = hb.c[2]; } else if (sn) { const y = poseYaw(C, shot.on[0], t); P[0].x += Math.sin(y) * sn.fwd; P[0].z += Math.cos(y) * sn.fwd; } // gerçekçi hayvanın yakın çekimi: kadrajın ortası gövde değil baştır
  // Orta çekimde yere inen baş (yiyen, içen hayvan): kadraj gövdeyle başın ortasına kayar, alt kenarı yere iner, eni baş kadar açılır. Başın o andaki gerçek yerinden ölçülür: baş kalkınca kadraj geri döner.
  let lowK = 0, lowW = 0; { const s1 = shot.frame === 'one' && shot.from < 0.3 && !L1 && P.length === 1 && shot.on.length === 1 ? C.snouts?.[shot.on[0]] : null; if (s1?.at) { const n = shot.on[0], TS = [-0.48, -0.4, -0.32, -0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24, 0.32, 0.4, 0.48].map((d) => { const Wd = Math.max(1e-3, Math.min(0.48, (shot.t1 - shot.t) / 4)), fE = (x) => (x >= 2 * Wd ? x : Wd + (x * x) / (4 * Wd)), tc = t - shot.t < shot.t1 - t ? shot.t + fE(Math.max(0, t - shot.t)) : shot.t1 - fE(Math.max(0, shot.t1 - t)); return tc + (d * Wd) / 0.48; }) /* bir saniyelik çan ağırlıklı ortalama: baş hızla inip kalkarken kamera sarsılmaz. Örnekler çekimin ucuna kıstırılmaz (kıstırılan örnek serbest kalırken kameranın hızı kırılıyordu: camera-jerk); pencerenin ortası çekimin başında yarım saniye içeriden başlar ve yumuşakça hızlanır, sonunda aynı biçimde durur */, pts = TS.flatMap((q) => s1.at(poseOf(C, n, q)) ?? []); if (pts?.length) { let hx = 0, hy = 0, hz = 0, ws = 0; pts.forEach((q, i) => { const w = pts.length > 1 ? 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / (pts.length + 1)) : 1; /* çan biçimli ağırlık: pencereye giren ve çıkan örnek kamerayı itmez */ hx += q[0] * w; hy += q[1] * w; hz += q[2] * w; ws += w; lowK += w * smoothstep(0.62, 0.3, (q[1] - (C.ground?.(q[0], q[2]) ?? 0)) / (C.heights?.[n] ?? 1)); }); hx /= ws; hy /= ws; hz /= ws; lowK /= ws; /* inme payı da örnek örnek ortalanır: ortalama yükseklikten hesaplanınca baş inerken pay üç dört karede 0'dan 1'e çıkıyor, kamera yarım birim yana atılıyordu (surprise: camera-jerk) */ { const kq = Math.max(0.5 * lowK, C.actors[n].leg?.quad && !C.actors[n].acts.some((x) => x.type === 'eat' && x.t0 < shot.t1 && x.t1 > shot.t) ? 0.62 : 0); /* yiyen hayvanda kadraj ağızla kabı izler (aşağıda): başa göre daraltılmaz, yoksa baş inip kalkarken kamera sarsılır */ /* dört ayaklının orta çekimi gövdenin ortasına değil baş–omuz yanına bakar: uzun gövdede baş kadrajın kenarında kalıyor, daralınca kesiliyordu */ if (lowK > 0) lowW = lowK * Math.hypot(hx - P[0].x, hz - P[0].z); if (kq > 0) { P[0].x += kq * (hx - P[0].x); P[0].z += kq * (hz - P[0].z); } } } } }
  // Tek kişilik çekimde tepki veren insanın yüzü: kadraj, başın gerçek yerini (çömelme, sıçrama, düşme, geriye yatma) bir saniyelik çan ağırlıklı ortalamayla izler.
  // Kare saftır (yalnız t'ye bağlı); pencere çekimin uçlarında yumuşakça durur, yani kesmede kamera başın o anki yerinde açılır ve sarsılmaz.
  let faceDy = 0, faceSy = 0, faceSx = 0; { const n1 = shot.frame === 'one' && !L1 && !shot.pair && P.length === 1 && shot.on.length === 1 ? shot.on[0] : null, fa = n1 && C.portraits?.[n1] && C.faceAt?.[n1]; if (fa) { const pr1 = C.portraits[n1], T0 = 0.3 * pr1.head, soft = (d) => d - T0 * Math.tanh(d / T0) /* küçük oynamada (konuşurken baş, gülerken sarsılma) kamera yerinde kalır; ötesini izler */, Wd = Math.max(1e-3, Math.min(0.42, (shot.t1 - shot.t) / 4)), fE = (x) => (x >= 2 * Wd ? x : Wd + (x * x) / (4 * Wd)), N = 15;
    const off = (ts) => { const f = fa(poseOf(C, n1, ts)); if (!f) return null; const s0 = followed(C, n1, ts, 1), g0 = C.ground?.(s0.x, s0.z) ?? 0; return [f.c[0] - s0.x, (f.eye[1] + f.mouth[1]) / 2 - (g0 + pr1.eye - 0.26 * pr1.head - (s0.low ?? 0)), f.c[2] - s0.z]; };
    const mean = (tt) => { const tc = tt - shot.t < shot.t1 - tt ? shot.t + fE(Math.max(0, tt - shot.t)) : shot.t1 - fE(Math.max(0, shot.t1 - tt)); let ex = 0, ey = 0, ez = 0, ws = 0; for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / (N + 1)), o = off(tc + ((i - (N - 1) / 2) / ((N - 1) / 2)) * Wd); if (!o) return null; ex += w * o[0]; ey += w * o[1]; ez += w * o[2]; ws += w; } const mx = ex / ws, mz = ez / ws, mh = Math.hypot(mx, mz), kh = mh > 1e-6 ? soft(mh) / mh : 0; return [mx * kh, soft(ey / ws), mz * kh]; };
    const L0 = shot.lag && (shot.lag[`${n1}|${shot.t}|${shot.t1}`] ??= { m: new Map(), lag: undefined }) /* bellek: shotOf kurar, çekimin `{ ...shot, fix }` kopyaları paylaşır. Kadraj aranırken aynı anların pozu her adayda baştan hesaplanıyordu: bir çekim dakikalar sürüyordu */, mk = C.drafting && L0 ? L0.m : null; let m = mk?.get(t); if (m === undefined) { m = mean(t); mk?.set(t, m); }
    if (m) { P[0].x += m[0]; P[0].z += m[2]; faceDy = m[1];
      if (shot.faceLag === undefined && L0?.lag !== undefined) shot.faceLag = L0.lag;
      if (shot.faceLag === undefined) { shot.faceLag = null; let ly = 0, lx = 0; const K = Math.max(8, Math.min(40, Math.round((Math.min(shot.t1, shot.t + 30) - shot.t) * 10))); for (let k = 0; k < K; k++) { const ts = lerp(shot.t, Math.min(shot.t1, shot.t + 30), (k + 0.5) / K), o = off(ts), mm = o && mean(ts); if (!mm) continue; ly = Math.max(ly, Math.abs(o[1] - mm[1])); lx = Math.max(lx, Math.hypot(o[0] - mm[0], o[2] - mm[2])); } shot.faceLag = [soft(lx), soft(ly)]; if (L0) L0.lag = shot.faceLag; } /* kamera yüzü yumuşak izler, yani hızlı harekette (sıçrama, düşme) geride kalır: çekim boyunca en büyük gecikme bir kez ölçülür, kadraj o kadar açık kurulur. Çekim içinde açılıp kapanmaz */
      if (shot.faceLag) { faceSx = shot.faceLag[0]; faceSy = shot.faceLag[1]; } } } }
  let gm = 0;
  if (C.ground) { for (const p of P) { p.g = C.ground(p.x, p.z); gm += p.g / P.length; } for (const p of P) p.h += p.g - gm; }
  let cx = 0, cz = 0, hMax = 0;
  for (const p of P) { cx += p.x / P.length; cz += p.z / P.length; hMax = Math.max(hMax, p.h); }
  // Yön açısı çekim başında sabitlenir: konuşan oyuncunun yüzüne doğru hafifçe döner.
  if (shot.frame === 'over' && P.length >= 2) {
    // Kamera A'nın arkasında, biraz yanında ve baş hizasının üstünde; B'nin yüzüne bakar. A'nın omzu ön planda kalır.
    const [a, b] = P, dx = a.x - b.x, dz = a.z - b.z, len = Math.hypot(dx, dz) || 1, ux = dx / len, uz = dz / len;
    // Kamera iki kişinin çizgisinin hep aynı yanındadır (sahnenin önü): omuzlar değişince sağ ile sol yer değiştirmez.
    const side = (shot.side === 'left' ? -1 : 1) * ((Math.abs(ux) > 0.25 ? ux : uz) >= 0 ? 1 : -1) * (shot.fix?.side ?? 1), back = a.h * 0.8 * (shot.zoom ?? 1) * (shot.fix?.zoom ?? 1) * (1 - (shot.push ?? 0.045) * u);
    const off = a.h * 1.2 * clamp(aspect / 1.78, 0.5, 1) * (shot.fix?.off ?? 1); // dar kadrajda öndeki oyuncu kadrajdan çıkmasın
    cam.fov = shot.fov;
    cam.position.set(a.x + ux * back - uz * side * off, gm + a.h * 1.06, a.z + uz * back + ux * side * off);
    if (C.ground) cam.position.y = Math.max(cam.position.y, C.ground(cam.position.x, cam.position.z) + 0.35);
    cam.lookAt(b.x, gm + b.h * (C.portraits?.[shot.on[1]] ? 0.8 : 0.62), b.z);
    cam.userData.focus = cam.position.distanceTo(_v.set(b.x, gm + b.h * 0.62, b.z)); cam.userData.tight = true;
    cam.userData.eye = { x: cam.position.x, y: cam.position.y, z: cam.position.z, shot }; // sarsıntısız konum: bakış titremesin
    cam.updateProjectionMatrix();
    return;
  }
  let az = shot.az != null ? THREE.MathUtils.degToRad(shot.az) : 0;
  if (shot.az == null && shot.frame === 'one') az = shot.face ?? 0; // yüzün üç çeyrek önü (bkz. faceOf), çekim boyunca sabit
  if (shot.az == null && track) az = shot.track.az;
  az += shot.fix?.az ?? 0; // dünyada: gövdelerin ve sırtların arkasında kalmamak için çekim boyunca sabit bir kayma
  az += (u - 0.5) * (shot.orbit != null ? THREE.MathUtils.degToRad(shot.orbit) : 0.05);
  if ((ek > 0 || side) && shot.az == null) { const fy = E.yaw ?? az, dd = Math.atan2(Math.sin(az - fy), Math.cos(az - fy)), a0 = (shot.face ?? 0) + (shot.fix?.az ?? 0) - fy; az += ((Math.sin(a0) < 0 ? -1.0 : 1.0) - dd) * (side ? 1 : ek); } /* yan, çekimin sabit açısından seçilir: kamera çekim içinde karşıya atlamaz */ /* hayvanın baktığı yöne göre bir radyan yandan */ // yemek: kamera biraz yandan bakar, çene ve yiyecek okunur
  const lie = shot.frame === 'one' && L1 && !L1.held && shot.from >= 0.3 ? P[0] : null, lr = lie ? C.propR?.[shot.on[0]] ?? lie.r : 0, flat = lie ? smoothstep(0.9, 0.3, lie.h / Math.max(0.02, 2 * lr)) : 0; /* yerde ya da masada duran eşyanın yakın çekimi: yassı eşyaya (tabak, mektup, balık) yukarıdan bakılır, yoksa kenarından bir çizgi görünür */ const el = lerp(Math.max(THREE.MathUtils.degToRad(shot.elev), 0.50 * flat) + (shot.fix?.el ?? 0), 0.05, ek); // yemek yiyen hayvanın yakın çekimi alçaktan: ağız ve yiyecek görünür, başın tepesi değil
  let cy, dist, sx = 0;
  if (shot.frame === 'one') {
    // İnsanın başı boyunun altıda biridir: yakın çekim başı ve omuzları, orta çekim belden yukarısını alır.
    const pr = C.portraits?.[shot.on[0]], hp = pr && pr.head / hMax, close = shot.from >= 0.3, from = pr ? (close ? 1 - 1.62 * hp : 1 - 0.50 * heights[shot.on[0]] / hMax) : shot.from, to = pr ? 1 + (close ? 0.24 : 0.4) * hp : shot.to;
    cy = L1?.at != null ? L1.at : lie ? L1.up + hMax / 2 : hMax * (from + to) / 2 + (L1 ? L1.up : 0); cy += faceDy; /* eşyanın kendisi ortadadır: insan ölçüsündeki 'üst üçte iki' penceresi tabağın üstündeki boşluğu çekiyordu */ // masadaki ya da eldeki eşyaya bakılır, altındaki zemine değil
    let H = hMax * (to - from) * (pr ? 1.12 : 1.3);
    { const hd = !pr && !L1 && !close && shot.on.length === 1 && C.actors[shot.on[0]]?.leg?.quad && !C.actors[shot.on[0]].acts.some((x) => x.type === 'eat' && x.t0 < shot.t1 && x.t1 > shot.t) ? C.snouts?.[shot.on[0]]?.head : null; if (hd) { H = Math.min(H, Math.max(hd / 0.17, 0.5 * H)); cy = hMax + 0.14 * H - H / 2; } } /* başın tepesi karenin üstünden ~%14 aşağıda: baş üst üçte birde, gövde altında */ // küçük başlı hayvan: orta çekim başa göre daralır (baş karenin ~%15'i), kadrajın üstü yerinde kalır, ayaklar dışarıda kalabilir (insanda belden yukarısı gibi)
    dist = Math.max(H / 2 / tan, (hMax * (aspect < 0.9 ? 0.88 : 0.95) * (pr ? to - from : 1)) / 2 / (tan * aspect)); if (lie) { const w = 2 * lr, hs = hMax * Math.cos(el) + w * Math.sin(el); dist = Math.max((hs * 1.45) / 2 / tan, (w * 1.3) / 2 / (tan * aspect)) + w / 2; } /* eşya boyuna değil kutusuna göre çekilir (eni de sayılır) ve kamera kutunun dışında kalır: 5 cm boyundaki tabakta kamera tabağın içine düşüyor, balık ve kemik kadrajdan taşıyordu */ if (faceSy > 0 || faceSx > 0) dist = Math.max(dist, (H + 2.7 * faceSy) / 2 / tan, (hMax * 0.95 * (pr ? to - from : 1) + 2.7 * faceSx) / 2 / (tan * aspect)); // dikey kadrajda tek kişi daha sıkı çekilir
    if (lowK > 0 && !pr) { const f2 = lerp(from, -0.08, lowK); cy = hMax * (f2 + to) / 2; { const a1 = hMax * (to - f2) * 1.3 / 2 / tan, a2 = (hMax * (aspect < 0.9 ? 0.88 : 0.95) + lowW * 1.5) / 2 / (tan * aspect), d0 = dist, sm = Math.pow(d0 ** 12 + a1 ** 12 + a2 ** 12, 1 / 12); dist = lerp(d0, sm, smoothstep(0, 0.3, lowK)); } /* yumuşak en büyük: üç sınırdan biri ötekini geçtiği karede kameranın hızı kırılmaz (baş inip kalkarken camera-jerk) */ } // yerdeki ağız ve kap kadrajda
    if (hb) { cy = hb.c[1]; const m = 1 - 0.4 * ek, ca = Math.cos(az), sa = Math.sin(az), zf = Math.min(1, (shot.zoom ?? 1) * (shot.fix?.zoom ?? 1)) /* yakınlaştırma boşluğu daraltır, başın gezdiği yeri değil */; dist = Math.max((hb.e[1] / zf + sn.head * 1.8 * m) / 2 / tan, ((Math.abs(hb.e[0] * ca) + Math.abs(hb.e[2] * sa)) / zf + sn.head * 1.4 * m) / 2 / (tan * aspect)) + (Math.abs(hb.e[0] * sa) + Math.abs(hb.e[2] * ca)) / 2; } /* başın çekim boyunca gezdiği yerin tamamı kadrajdadır: havlarken burun, hırlarken baş dışarı çıkmaz */
    else if (sn) { const k = hMax / heights[shot.on[0]]; cy = sn.eye * k - sn.head * 0.10; dist = Math.max((sn.head * 2.3) / 2 / tan, (sn.head * 2.0) / 2 / (tan * aspect)); } // baş ve kulaklar: göz hizası ortada
    if (shot.pair && P.length > 1) { // sarılan ikili: kısanın göğsünden uzunun tepesine, ikisi birden kadrajdadır
      const ends = P.map((p, i) => { const f = C.portraits?.[shot.on[i]], h = heights[shot.on[i]] - (P[i].low ?? 0), g = p.h - h; return [g + h * (f ? (close ? 1 - (2.6 * f.head) / h : 0.45) : close ? 0.3 : 0.1), g + h * (f ? 1 + (0.4 * f.head) / h : 1.14)]; });
      const lo = Math.min(...ends.map((e) => e[0])), hi = Math.max(...ends.map((e) => e[1])), gap = FOLLOW.reduce((v, [o, k]) => { const S = closing(C, shot.on[0], shot.pair.act, Math.max(C.start, t + o)); return v + k * (S.d - S.need * S.k * S.sum); }, 0), w = gap / 2 + Math.max(...P.map((p) => p.r)) * 0.9;
      cy = (lo + hi) / 2; dist = Math.max(((hi - lo) * 1.08) / 2 / tan, w / (tan * aspect));
    }
  } else if (track) { // uzaklık çekim boyunca aynıdır: yan yana yürüyenlerin en açık anına göre bir kez bulunur
    const c = Math.cos(az), s = Math.sin(az), T = tan * aspect, side = shot.track.dir[0] * c - shot.track.dir[1] * s; let need = 0;
    for (const p of shot.track.P) need = Math.max(need, (Math.abs(p.x * c - p.z * s) + p.r + shot.pad * Math.min(1, aspect)) / (T * (1 - Math.abs(shot.lead * side))) + p.x * s + p.z * c);
    cy = hMax * 0.55; dist = Math.max((hMax * shot.fill) / 2 / tan, need);
    sx = shot.lead * side * dist * (shot.zoom ?? 1) * (shot.fix?.zoom ?? 1) * T; // yürünen yönde boşluk
  } else {
    let w = 0;
    for (const p of P) w = Math.max(w, Math.abs((p.x - cx) * Math.cos(az) - (p.z - cz) * Math.sin(az)));
    cy = hMax * (shot.elev < 0 ? 0.62 : 0.56);
    dist = Math.max((hMax * shot.fill) / 2 / tan, (w * 2 + (P.length === 1 && C.snouts?.[shot.on[0]] ? Math.min(shot.pad, Math.max(P[0].r * 2.6, hMax * 1.6)) /* tek küçük hayvan (fare) okunur boyda: boşluk metreyle değil boyuyla ölçülür */ : shot.pad) * 2 * Math.min(1, aspect)) / 2 / (tan * aspect));
    // Yukarıdaki kural yalnız merkezlere bakar; kalabalık grupta, dikey kadrajda ya da yandan bakışta kenardakiler kesilir.
    // Sığdırma: her oyuncunun gerçek yatay kaplamı (konum ± yarı en, kameraya yakınlığı hesaba katılarak) kadrajın
    // FIT kadarına girene dek kamera geri çekilir, gerekiyorsa bakış noktası yana kayar. Zaten sığan grup aynen kalır.
    const fit = fitGroup(P, cx, cy, cz, az, el, dist, tan * aspect * FIT);
    dist = fit.dist; sx = fit.shift;
  }
  dist *= (shot.zoom ?? 1) * (shot.fix?.zoom ?? 1) * (1 - (shot.push ?? 0.045) * u); // her çekimde belli belirsiz bir yaklaşma (push ile ayarlanır)
  let widen = 1; if (C.box && aspect < 1.05) { // dikey ve kare kadraj odanın içinde kalır: duvarın üstündeki boşluk görünmez
    const B = C.box, dx = Math.sin(az) * Math.cos(el), dz = Math.cos(az) * Math.cos(el), max = Math.min(dx ? (dx > 0 ? B.x1 - cx : B.x0 - cx) / dx : 1e9, dz ? (dz > 0 ? B.z1 - cz : B.z0 - cz) / dz : 1e9); const over = dist / Math.max(1.2, max); if (over > 1) { widen = Math.min(over, 0.545 / tan); dist = Math.max(1.2, max); } cam.userData.tightness = over / widen; // sığmazsa mercek genişler (en çok ~57°)
  } else { cam.userData.tightness = 0;
    // Yatay kadrajda kamera ön duvarın dışına çıkabilir (duvar çizilmez), ama tavanın ön kenarı kadraja girmemelidir: girecekse kamera o kadar yaklaşır, mercek aynı ölçüde genişler.
    if (C.box?.top && shot.frame !== 'one') { const B = C.box, dx = Math.sin(az) * Math.cos(el), dz = Math.cos(az) * Math.cos(el), x0 = cx + Math.cos(az) * sx, z0 = cz - Math.sin(az) * sx, room = Math.min(dx ? (dx > 0 ? B.x1 - x0 : B.x0 - x0) / dx : 1e9, dz ? (dz > 0 ? B.z1 - z0 : B.z0 - z0) / dz : 1e9);
      const bare = (d) => { const out = (d - Math.max(0, room)) * Math.cos(el) - 0.25; return out <= 0 ? -1 : Math.atan((tan * dist) / d) - el - Math.atan((B.top + 0.2 - cy - Math.sin(el) * d) / out); }; // > 0: tavanın kenarı kadrajda
      if (room > 1 && dist > room && bare(dist) > 0) { let lo = Math.max(room, dist * tan / Math.tan(0.5)), hi = dist; if (lo < hi) { for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (bare(m) > 0) hi = m; else lo = m; } widen = dist / lo; dist = lo; if (!track) for (let i = 0; i < 4; i++) { const f = fitGroup(P, cx, cy, cz, az, el, dist, tan * widen * aspect * FIT); sx = f.shift; if (f.dist <= dist * 1.002 || tan * widen > 0.545) break; widen *= f.dist / dist; } /* yakındaki oyuncu geniş mercekte kenardan taşmasın */ } } }
  }
  cy += (shot.fix?.lift ?? 0) * hMax; // zıplayış, havada uçan eşya: kadraj yukarı kayar
  cam.fov = widen === 1 ? shot.fov : THREE.MathUtils.radToDeg(Math.atan(tan * widen)) * 2;
  if (shot.fix?.pan) sx += shot.fix.pan * dist * tan * widen * aspect; // kenardaki figür yarım kalmasın diye kadraj yana kayar
  if (sx) { cx += Math.cos(az) * sx; cz -= Math.sin(az) * sx; }
  cam.position.set(cx + Math.sin(az) * Math.cos(el) * dist, Math.max(hb ? Math.min(0.15, sn.head * lerp(1.2, 0.5, ek)) : 0.15, cy + Math.sin(el) * dist) /* küçük hayvanın (fare) yakın çekimi tepeden değil göz hizasından */, cz + Math.cos(az) * Math.cos(el) * dist);
  if (C.box?.top) cam.position.y = Math.min(cam.position.y, C.box.top); /* kamera tavanın altında kalır: üstünden bakınca tavan çizilmez, duvarın tepesinde karanlık bir boşluk açılırdı */
  if (C.ground) cam.position.y = Math.max(gm + cy + Math.sin(el) * dist, C.ground(cam.position.x, cam.position.z) + (hb ? Math.min(0.35, Math.max(0.04, sn.head * lerp(1.2, 0.4, ek))) : 0.35)); /* gerçekçi hayvanın yakın çekiminde kamera başın hizasına iner (kedi, fare): 0.35'lik pay onlara tepeden baktırır */ // kamera araziye girmez
  cam.lookAt(cx, gm + cy, cz);
  cam.userData.focus = dist; cam.userData.tight = shot.frame === 'one' || track;
  cam.userData.eye = { x: cam.position.x, y: cam.position.y, z: cam.position.z, shot };
  cam.updateProjectionMatrix();
}

/** Çekimi bir öncekine bağlar: ikisi aynı kişileri neredeyse aynı kadrajla gösteriyorsa kesme yerine kamera süzülür (shot.glide). Geçişte ve kartta kesme kalır. */
function linkShots(prev, shot, s, C, heights, aspect) {
  if (!prev || s.via || [...prev.on].sort().join() !== [...shot.on].sort().join() || C.cards.some((K) => (K.t0 ?? K.t) < shot.t + 0.4 && K.t + K.dur > shot.t - 0.4)) return;
  const at = [0, 0, 0], on = shot.on.filter((n) => C.actors[n]); if (!on.length) return;
  for (const n of on) { const q = spot(C, n, shot.t); at[0] += q.x / on.length; at[1] += (groundAt(C, q.x, q.z) + heights[n] * 0.85) / on.length; at[2] += q.z / on.length; }
  const [A, B] = [prev, shot].map((x) => { const cam = new THREE.PerspectiveCamera(50, aspect); aimShot(cam, x, C, heights, shot.t, aspect); cam.updateMatrixWorld(); return { eye: cam.position.toArray(), dir: cam.getWorldDirection(new THREE.Vector3()).toArray(), fov: cam.fov, at }; });
  if (nearlySame(viewChange(A, B))) shot.glide = { from: prev, dur: Math.max(0.05, Math.min(0.9, (shot.t1 - shot.t) * 0.85)) };
}

/** Savurmanın yönü: yeni çekimin kişileri eski kameranın sağında (1) mı solunda (-1) mı kalıyor? Kamera onlara doğru savrulur. */
function whipSide(prev, shot, C, heights, aspect) {
  const cam = new THREE.PerspectiveCamera(50, aspect), on = shot.on.slice(shot.frame === 'over' ? 1 : 0).filter((n) => C.actors[n]); if (!on.length) return 1;
  aimCamera(cam, prev, C, heights, shot.t, aspect); const d = cam.getWorldDirection(new THREE.Vector3());
  const side = on.reduce((s, n) => { const q = spot(C, n, shot.t); return s + ((q.x - cam.position.x) * -d.z + (q.z - cam.position.z) * d.x) / on.length; }, 0);
  return side < -0.05 ? -1 : 1;
}

/** Sarsıntı: `shake` adımlarından sonra sönümlenen, zamanın kapalı biçimli fonksiyonu (durum tutmaz). */
function shakeCamera(cam, C, t) {
  let x = 0, y = 0, r = 0;
  for (const sh of C.shakes ?? []) {
    const d = t - sh.t;
    if (d < 0 || d > 0.9) continue;
    const k = sh.amp * Math.exp(-d * 6.5);
    x += Math.sin(d * 71 + sh.t * 3.1) * 0.09 * k; y += Math.sin(d * 89 + sh.t * 1.7) * 0.11 * k; r += Math.sin(d * 63 + sh.t) * 0.012 * k;
  }
  if (!x && !y) return;
  cam.position.x += x; cam.position.y += y; cam.rotation.z += r;
}
const _far = new THREE.PerspectiveCamera();
const FLIPS = new WeakMap();
/**
 * Kesme figürün bu çekimdeki yönü: 1 çizildiği gibi, −1 aynalı; arada kısa bir dönüş. Figür, ekranda baktığı ya da yürüdüğü yana bakar;
 * kameraya dönükken son yönünü korur (kararsız kalıp titremez). Çekim başında dönüş olmaz: yeni kadraj doğru yönle açılır. Saf (sonuç önbelleğe alınır).
 */
function flipAt(C, n, t, shot) {
  const faces = C.actors[n].spec.faces ?? 'right';
  if (faces === 'front') return 1;
  let per = FLIPS.get(shot); if (!per) FLIPS.set(shot, (per = {}));
  if (!per[n]) {
    const a = C.actors[n], native = faces === 'left' ? -1 : 1, cam = new THREE.PerspectiveCamera(), E = [[-Infinity, null]], shots = { ...shot, spec: shot.spec };
    for (let k = Math.floor((shot.t - 0.8) * 30); k <= Math.ceil((shot.t1 + 0.8) * 30); k++) {
      const s = k / 30, x = a.acts.find((v) => v.type === 'spin' && s > v.t0 && s < v.t1);
      if (x) continue;
      const p = poseBase(C, n, s, null, null, true); aimCamera(cam, shots, C, C.heights ?? {}, s, C.aspect ?? 16 / 9);
      const e = cam.userData.eye, side = Math.sin(p.rotY + (p.walk.amount > 0.3 ? 0 : p.headYaw) - Math.atan2(e.x - p.x, e.z - p.z)), was = E.at(-1)[1];
      if (Math.abs(side) > (was == null ? 0.2 : 0.32) && Math.sign(side) !== was) E.push([s, Math.sign(side)]);
    }
    if (E.length > 1) E[0][1] = E[1][0] < shot.t + 0.1 ? E[1][1] : native; else E[0][1] = native;
    per[n] = E.map(([s, d]) => [s, d * native]);
  }
  let v = per[n][0][1];
  for (let i = 1; i < per[n].length; i++) { const [s, d] = per[n][i]; if (t < s - 0.1) break; v = lerp(per[n][i - 1][1], d, s <= shot.t + 0.1 ? 1 : smoothstep(s - 0.1, s + 0.12, t)); }
  return v;
}
const TRACK_AZ = THREE.MathUtils.degToRad(55), TRACK_MAX = THREE.MathUtils.degToRad(75);
/** İzleme çekiminin sabitleri: gidilen yön, kameranın yanda ve biraz önde durduğu açı (seyircinin tarafında), birlikte yürüyenlerin birbirine göre yerleri. Saf. */
function planTrack(C, s, shot, named) {
  const during = (n) => C.actors[n]?.moves.filter((m) => m.t0 < s.t1 && m.t1 > s.t) ?? [];
  if (!named) { const go = shot.on.filter((n) => !C.actors[n].isProp && during(n).length); shot.on = go.length ? go : shot.on.slice(0, 1); }
  const on = shot.on.filter((n) => C.actors[n]); let x = 0, z = 0, far = null;
  for (const n of on) for (const m of during(n)) { const p = locate(C.actors[n], Math.max(s.t, m.t0)), q = locate(C.actors[n], Math.min(s.t1, m.t1)), v = [q.x - p.x, q.z - p.z], d = Math.hypot(...v); x += v[0]; z += v[1]; if (d > (far?.d ?? 0)) far = { v, d }; }
  if (far && Math.hypot(x, z) < far.d * 0.5) [x, z] = far.v; // gidip dönen: en uzun yürüyüşün yönü
  const len = Math.hypot(x, z), dir = len > 0.05 ? [x / len, z / len] : [0, 0], yaw = Math.atan2(x, z), sides = [wrap(yaw - TRACK_AZ), wrap(yaw + TRACK_AZ)];
  const az = len > 0.05 ? clamp(Math.abs(sides[0]) <= Math.abs(sides[1]) ? sides[0] : sides[1], -TRACK_MAX, TRACK_MAX) : on.length ? faceOf(C, shot) : 0, P = [];
  for (let k = 0; k <= 16 && on.length; k++) { const q = on.map((n) => followed(C, n, lerp(s.t, s.t1, k / 16))), mx = q.reduce((v, p) => v + p.x, 0) / q.length, mz = q.reduce((v, p) => v + p.z, 0) / q.length; q.forEach((p, i) => P.push({ x: p.x - mx, z: p.z - mz, r: C.radii?.[on[i]] ?? 0.5 })); }
  return { az, dir, P };
}
/** Netliğin kaymaya başladığı an: yazılan `focusAt`; yoksa ikinci kişinin bu çekimdeki ilk repliğinin hemen öncesi; o da yoksa çekimin ortası. */
function rackTime(C, s, shot) {
  if (shot.focusAt != null) return s.t + shot.focusAt;
  const line = C.actors[shot.focus[1]]?.lines.find((l) => l.start > s.t + 0.5 && l.start < s.t1);
  return line ? Math.max(s.t + 0.3, line.start - RACK * 0.6) : s.t + Math.max(0.2, (s.t1 - s.t - RACK) * 0.5);
}
/** Çekimin kadrajı: açık adlar ya da çekim başında görünen (veya çekim sırasında giren) oyuncular ve yerde duran eşyalar. Saf. */
function shotOf(C, s) {
  // Çekim başında yerde duran (elde olmayan, görünür) eşyalar adsız grup çekimlerinde kadraja dahildir.
  const last = (list, key) => list.filter((e) => e[key] <= s.t + 1e-6).at(-1);
  const loose = C.names.filter((n) => {
    const a = C.actors[n];
    if (!a.isProp) return false;
    const vis = last(a.vis.map(([t, v]) => ({ t, v })), 't'), att = last(a.attach, 't');
    return (vis ? vis.v : 1) > 0 && !(att && att.to);
  });
  // Çekim başında görünen ya da çekim sırasında sahneye giren oyuncular kadraja girer.
  const people = C.names.filter((n) => {
    const a = C.actors[n];
    if (a.isProp) return false;
    const v0 = last(a.vis.map(([t, v]) => ({ t, v })), 't');
    return (v0 ? v0.v : 1) > 0 || a.vis.some(([t, v]) => v > 0 && t > s.t && t < s.t1);
  });
  const shot = { ...parseShot(s.spec, people.length ? [...people, ...loose] : C.names), t: s.t, t1: s.t1, lag: {} };
  if (shot.frame === 'over' && !shot.focus && !shot.side && turnedFrom(C, shot, shot.on[0], shot.on[1])) Object.assign(shot, SHOTS.medium, { type: 'medium', on: [shot.on[1]] });
  if (shot.frame === 'track') shot.track = planTrack(C, s, shot, typeof s.spec === 'string' ? s.spec.includes(':') : !!s.spec.on);
  if (shot.focus) shot.rackAt = rackTime(C, s, shot);
  if (shot.frame === 'one' && C.actors[shot.on[0]]) {
    // Sarılırken tek kişiye bakılmaz: kadraja ikisi girer, kamera aralarındaki çizgiye dik (biraz çekimin sahibinin yüzünden yana) durur.
    const n = shot.on[0], h = C.actors[n].acts.find((x) => x.type === 'hug' && Math.min(x.t1, s.t1) - Math.max(x.t0, s.t) > Math.min(0.5, (s.t1 - s.t) * 0.3)), o = h && (h.with ?? h.arg);
    if (o && !C.actors[o].isProp) {
      const t = lerp(h.t0, h.t1, 0.5), p = locate(C.actors[n], t), q = locate(C.actors[o], t), dx = q.x - p.x, dz = q.z - p.z, k = Math.abs(dx) > 0.2 ? Math.sign(dx) : 1;
      shot.on = [n, o]; shot.pair = { act: h };
      if (shot.az == null) shot.face = Math.atan2(-dz * k, dx * k) + 0.18 * k;
    } else if (shot.az == null) shot.face = faceOf(C, shot);
  }
  return shot;
}
/**
 * Dar kadraj (dikey, kare) için yeniden kadrajlama: geniş kadraja göre yazılmış grup çekiminde kişiler ufacık kalıyorsa sırasıyla: kamera gruba yandan
 * bakar (kişiler derinlemesine dizilir); konuşma varsa kadraj konuşana geçer; yoksa o sırada bir şey yapanla en yakınları kalır. Çekim listesini
 * yerinde değiştirir, bir kez çalışır. Yazarın verdiği `az` değişmez.
 */
const HOLD = { toon: 0.13, person: 0.19, move: 0.15, behind: 0.45, front: 0.3 }; // herkesin tutulduğu en küçük boy (en uzunun kadraj yüksekliğine oranı; insanın başı boyuna göre küçüktür, yüzü daha erken okunmaz olur), birbirini örten çiftlerin ve önde duran ağaçların en çok payı
/** Görünen oyuncuların t anındaki yeri, eni ve boyu (foreground için). */
const standingOf = (C, names, heights, t) => names.filter((n) => C.actors[n] && !C.actors[n].isProp && visibleAt(C.actors[n], t)).map((n) => ({ ...spot(C, n, t), r: C.radii?.[n] ?? 0.5, h: heights[n] }));
function recut(C, heights, aspect) {
  if (aspect >= 1.05 || C.recut) return; C.recut = true;
  const cam = new THREE.PerspectiveCamera(50, aspect), out = [], seen = new Set(C.talks.map((q) => q.who));
  const size = (s, spec) => { const shot = shotOf(C, { ...s, spec }); let v = 9; for (const u of [0, 0.5, 1]) { aimShot(cam, shot, C, heights, lerp(s.t, s.t1, u), aspect); const big = Math.max(...shot.on.filter((n) => C.actors[n] && !C.actors[n].isProp).map((n) => heights[n] - (spot(C, n, lerp(s.t, s.t1, u)).low ?? 0)), 0.01), over = cam.userData.tightness; v = Math.min(v, (big / (2 * cam.userData.focus * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2))) * (over > 1.02 ? 0.2 / over : 1)); } return v; };
  const back = (s, on, az) => { let k = 0; for (const n of on) for (const u of [0.25, 0.75]) { const p = poseBase(C, n, lerp(s.t, s.t1, u), null, null, true); if (Math.abs(wrap(p.rotY + p.headYaw - deg(az))) > 1.75) k += 0.5 / on.length; } return k; }; // sırtı dönük kalanların payı
  const behindOf = (s, on, az) => { let k = 0, N = 0; const c = Math.cos(deg(az)), q = Math.sin(deg(az)); for (const u of [0.25, 0.75]) on.forEach((m, i) => on.slice(i + 1).forEach((n) => { const p = locate(C.actors[m], lerp(s.t, s.t1, u)), o = locate(C.actors[n], lerp(s.t, s.t1, u)), dx = o.x - p.x, dz = o.z - p.z; N++; k += clamp(1.3 - Math.abs(dx * c - dz * q) / (((C.radii?.[m] ?? 0.4) + (C.radii?.[n] ?? 0.4)) * 0.6)) * (Math.abs(dx * q + dz * c) > 0.15 ? 1 : 0); })); return N ? k / N : 0; }; // biri ötekinin arkasında kalan çiftlerin payı
  const covered = (s, spec) => { if (!C.decor?.length) return 0; const shot = shotOf(C, { ...s, spec }); let k = 0; for (const u of [0.1, 0.5, 0.9]) { const t = lerp(s.t, s.t1, u); aimSteady(cam, shot, C, heights, t, aspect); cam.updateMatrixWorld(); const F = foreground(cam, C.decor, standingOf(C, shot.on, heights, t), aspect); k += Math.max(0, F.frame - 0.07) * 3 + Math.max(0, F.body - 0.08); } return k < 0.9 ? 0 : Math.min(0.7, k / 3); }; // önde duran ağaçların kapattığı pay
  for (const s of C.shots) {
    const base = shotOf(C, s), folk = base.on.filter((n) => C.actors[n] && !C.actors[n].isProp);
    if ((base.frame !== 'all' && base.frame !== 'group') || folk.length < 2) {
      // Tek kişi ve odanın öbür ucundaki eşyalar: kamera duvarı geçemez, ikisini birden almaya çalışırken kişi kadrajın dışında kalırdı. Eşya bırakılır.
      if (folk.length && base.on.length > 1 && C.box && base.frame !== 'one') { size(s, { ...(typeof s.spec === 'object' ? s.spec : {}), type: base.type ?? 'full', on: base.on }); if (cam.userData.tightness > 1.02) { out.push({ ...s, spec: { ...(typeof s.spec === 'object' ? s.spec : {}), type: base.type ?? 'full', on: folk } }); continue; } }
      out.push(s); continue;
    }
    const want = base.frame === 'all' ? 0.30 : 0.38, titled = C.titles.some((T) => T.t < s.t1 - 0.2 && T.t + T.dur > s.t + 0.2), props = base.on.filter((n) => !folk.includes(n));
    // Alçak güneşe karşı dönen açı seçilmez (bkz. glare): sudaki pırıltı beyaza yanar, oyuncular pusun içinde siluet kalır. Yazarın `az`'ı sınanmaz.
    const best = (on, hold) => { let b = null; for (const az of base.az != null ? [base.az] : [0, -24, 24, -40, 40, -54, 54]) { const spec = { ...(typeof s.spec === 'object' ? s.spec : {}), type: base.type ?? 'full', on, az, ...(base.az == null && { turnable: true }) /* açıyı motor seçti: kalabalıktan kaçmak için yeniden dönebilir */ }, sun = base.az != null ? 0 : glare(C, deg(az), base.fov, aspect), raw = size(s, spec); if (hold && (raw < hold || behindOf(s, on, az) > HOLD.behind || covered(s, spec) > HOLD.front)) continue; const v = raw * (1 - covered(s, spec)) * (1 - 0.35 * back(s, on, az)) * (1 - 0.75 * behindOf(s, on, az)) * (1 - 0.8 * sun); if (!b || v > b.v * 1.06) b = { v, spec }; if (v >= want && behindOf(s, on, az) < 0.3 && sun < 0.05) break; } return b; };
    let b = best(folk); // yerde duran eşya kadrajı genişletmez
    if (b.v >= want * (titled ? 0.6 : 0.75)) { out.push({ ...s, spec: { ...b.spec, on: props.length && size(s, { ...b.spec, on: [...folk, ...props] }) >= b.v * 0.9 ? [...folk, ...props] : folk } }); continue; }
    const talks = C.talks.filter((q) => folk.includes(q.who) && q.t0 >= s.t - 0.05 && q.t0 < s.t1 - 0.6).sort((p, q) => p.t0 - q.t0);
    const act = (n) => { const a = C.actors[n], hit = (x, y) => Math.max(0, Math.min(y, s.t1) - Math.max(x, s.t)); return a.moves.reduce((v, m) => v + hit(m.t0, m.t1) * 1.5, 0) + a.acts.reduce((v, x) => v + hit(x.t0, x.t1), 0) + a.lines.reduce((v, l) => v + hit(l.start, l.end) * 2, 0) + (seen.has(n) ? 0.05 : 0); };
    const main = [...folk].sort((p, q) => act(q) - act(p))[0], P = locate(C.actors[main], (s.t + s.t1) / 2), far = (n) => { const q = locate(C.actors[n], (s.t + s.t1) / 2); return Math.hypot(q.x - P.x, q.z - P.z); };
    const mates = new Set(C.names.flatMap((n) => C.actors[n].acts.filter((x) => x.t1 > s.t + 0.2 && x.t0 < s.t1 - 0.2).flatMap((x) => { const o = [x.with, x.to, x.from, x.arg, x.mate].filter((q) => typeof q === 'string' && folk.includes(q)); return n === main ? o : o.includes(main) ? [n] : []; }))); // verilen, sarılınan kişi kadrajdan atılmaz
    // Herkesi gösteren kadraj küçülse de okunuyorsa kimse atılmaz: genel çekim "burada kimler var"ı anlatır. Konuşma varsa kadraj yine konuşana geçer (aşağıda).
    const human = folk.some((n) => C.actors[n].spec.kind === 'person'), goes = C.actors[main].moves.some((m) => m.t0 < s.t1 - 0.3 && m.t1 > s.t + 0.3); // grup çekiminde bu ancak biri yürüyüp giderken geçerlidir: dururken kadraj oynayanların yanında kalır
    const crowd = base.frame === 'all' || goes ? best(folk, human ? HOLD.person : base.frame === 'all' ? HOLD.toon : HOLD.move) : null; if (crowd) b = crowd;
    let group = crowd ? folk : [main]; if (!crowd) for (const n of folk.filter((q) => q !== main).sort((p, q) => mates.has(q) - mates.has(p) || far(p) - far(q))) { const c = best([...group, n]); if (c.v < want * (mates.has(n) ? 0.5 : 0.75)) break; group.push(n); b = c; }
    if (group.length === 1) b = { spec: { type: 'full', on: [main], ...(QUAD_KINDS.includes(C.actors[main].spec.kind) && { zoom: 1.45 }) } }; // dört ayaklının boyu eninden kısadır
    let last = { ...s, spec: { ...b.spec, on: group } }, rows = [last];
    for (const q of talks) { const t = Math.max(s.t, q.t0 - 0.12), who = last.spec.on; if (who.includes(q.who) && (who.length === 1 || mates.has(q.who) || (q.who === main && mates.size))) continue; const spec = { type: 'medium', on: [q.who] }; if (t - last.t < 0.9) { if (rows.length === 1) last.spec = spec; continue; } last.t1 = t; last = { ...s, t, via: null, spec }; rows.push(last); }
    last.t1 = s.t1; if (base.frame === 'all' && base.az == null && !(typeof s.spec === 'object' ? s.spec.on : s.spec.includes(':')) && group.length < folk.length) rows[0].left = folk.filter((n) => !group.includes(n)); /* genel çekime sığmayanlar: denetim söyler */ out.push(...rows);
  }
  C.shots.splice(0, C.shots.length, ...out);
}
/**
 * Güneşe karşı çekim (0–1): `az` açısındaki kamera alçak güneşe ne kadar dönük. Güneş kadrajın yatay açıklığına (ve 11° payına) girince artar;
 * ufka yakın güneşte tamdır, 28°'nin üstünde sıfır. Yalnız güneşi alçak dünyalarda (C.sunAt: orman, göl) çalışır. Saf.
 */
function glare(C, az, fov, aspect) {
  const S = C.sunAt; if (!S) return 0;
  const half = Math.atan(Math.tan(deg(fov) / 2) * aspect);
  return clamp((half + 0.2 - Math.abs(wrap(az - S.az + Math.PI))) / 0.2) * clamp((0.49 - S.el) / 0.245);
}
/**
 * b'nin yüzü a'dan çekim boyunca öteye mi dönük? Oturan yalnız başını çevirebilir: arkasında durana omuz üstünden bakınca konuşanın ensesi görünüyordu; böyle çekim onun yüzüne döner
 * (medium). Konuşurken ölçülür, konuşmuyorsa çekim boyunca. Saf.
 */
function turnedFrom(C, shot, a, b) {
  const A = C.actors[a], B = C.actors[b]; if (!A || !B || A.isProp || B.isProp || B.spec.kind === 'cutout' || !(B.sits.length || B.naps?.length)) return false;
  let s = 0, N = 0;
  for (const talk of [true, false]) { for (let k = 0; k < 9; k++) { const t = lerp(shot.t + Math.min(0.5, (shot.t1 - shot.t) * 0.4), shot.t1 - 0.02, k / 8); if (talk && !B.lines.some((l) => t > l.start && t < l.end)) continue; const p = poseBase(C, b, t, null, null, true), q = bodyAt(A, t); if (!((p.sit ?? 0) > 0.5)) continue; s += Math.abs(wrap(p.rotY + p.headYaw - Math.atan2(q.x - p.x, q.z - p.z))); N++; } if (N) break; }
  return N >= 2 && s / N > 1.3;
}
/** Tek kişilik çekimin açısı: oyuncunun çekim boyunca (en çok konuşurken) baktığı yöne göre seçilir ve çekim boyunca değişmez. Saf. */
function faceOf(C, shot) {
  const n = shot.on[0], a = C.actors[n], base = clamp(poseYaw(C, n, shot.t + 0.5), -1.25, 1.25) * shot.follow;
  if (a.isProp) return base;
  if (a.spec.kind === 'cutout') return 0; // düz çizim zaten kameraya döner
  // Kapıyı açan ya da kapatan yüzünü kapıya döner: kamera odada, kapı boşluğunun önünde (menteşe yanına doğru) durur; el, kol ve eşiğe atılan adım boşluktan görünür.
  { const x = a.acts.find((x) => x.type === 'door' && x.t0 < shot.t1 && x.t1 > shot.t), d = x && C.doors?.[x.arg.door]; if (d) { const v = d.kind === 'fridge' ? -FRIDGE_VIEW : DOOR_VIEW, c = Math.cos(v), q = Math.sin(v) * d.s; return Math.atan2(d.n[0] * c + d.t[0] * q, d.n[1] * c + d.t[1] * q); } }
  // Yiyen ya da içen dört ayaklı: kamera baş yönünün bir radyan yanında durur (alışılmış açıya yakın yanda). Tam karşıdan bakınca yiyecek kamerayla hayvanın arasında, karenin altında kalıyor; yandan ağız da kap da okunur.
  if (QUAD_KINDS.includes(a.spec.kind)) { const x = a.acts.find((x) => x.type === 'eat' && x.t0 < shot.t1 - 0.05 && x.t1 > shot.t); if (x) { const f = poseBase(C, n, clamp((x.t0 + x.t1) / 2, shot.t, shot.t1 - 0.02), null, null, true).rotY, A = wrap(f - 1), B = wrap(f + 1); return Math.abs(wrap(A - base)) <= Math.abs(wrap(B - base)) ? A : B; } }
  const list = [], len = shot.t1 - shot.t, t0 = shot.t + Math.min(0.5, len * 0.4);
  for (let k = 0; k < 12; k++) {
    const t = lerp(t0, shot.t1 - 0.02, k / 11);
    if (a.acts.some((x) => x.type === 'spin' && t > x.t0 && t < x.t1)) continue;
    const p = poseBase(C, n, t, null, null, true);
    list.push([p.rotY + p.headYaw, a.lines.some((l) => t > l.start && t < l.end) ? 3 : 1]);
  }
  const { angle, sure } = meanAngle(list);
  if (sure < 0.35) return base; // sürekli dönüyor: alışılmış açı
  let to = null; // konuşulan kişi: kamera, ikisini birleştiren çizginin hep aynı yanında kalır
  for (const e of a.gaze ?? []) if (e.t < shot.t1 - 0.1 && C.actors[e.to] && !e.react /* kısa tepki bakışı kameranın yanını değiştirmez */) to = e.to;
  const p = locate(a, t0), q = to && locate(C.actors[to], t0);
  return faceAzimuth(angle, base, q && Math.hypot(q.x - p.x, q.z - p.z) > 0.2 ? Math.atan2(q.x - p.x, q.z - p.z) : null, QUAD_KINDS.includes(a.spec.kind) ? 0.9 : undefined); // hayvanın çekimi de yüzünü gösterir: tam profilde (ölçülen 77°) yüz okunmuyordu; yarım profile kadar alışılmış açı kalır
}
const SAMPLES = [0.02, 0.25, 0.5, 0.75, 0.98];
/** Sahnenin dünyada kapladığı yer (yerel [x, z] noktaları): oyuncuların ve kameraların geçtiği yerler. Dünya kurulmadan önce hesaplanır. Saf. */
function footprint(C, aspect) {
  const actors = [], cameras = [], heights = Object.fromEntries(C.names.map((n) => [n, (C.actors[n].isProp ? 0.6 : 1.9) * (C.actors[n].spec.scale ?? 1)])), cam = new THREE.PerspectiveCamera(50, aspect);
  // Masadaki eşyaya kendiliğinden yaklaşan (pick, put, eat…) masanın yerini kapmaz: o yürüyüşün ucu (near) odayı büyütür ama mobilyayı yerinden etmez; masa eşyanın altına gelir, yürüyen önünde durur (planWalks).
  const rests = C.names.flatMap((n) => { const a = C.actors[n]; return a.isProp ? [a.start, ...a.attach.filter((e) => e.at).map((e) => e.at)] : []; }).filter(Boolean), onRest = (m) => m.auto && rests.some((q) => Math.hypot(q[0] - m.auto[0], q[1] - m.auto[1]) < 0.02);
  for (const n of C.names) { const a = C.actors[n]; if (!a.vis.some(([, v]) => v > 0)) continue; actors.push(...(a.doorStart || typeof a.spec.at === 'string' ? [] : [a.start]), ...a.moves.filter((m) => m.door == null).map((m) => m.to), ...a.attach.filter((e) => e.at).map((e) => e.at)); } // kapının ve buzdolabının önü ve ardı odayı büyütmez
  for (const s of C.shots) { const shot = shotOf(C, s); for (const u of SAMPLES) { aimCamera(cam, shot, C, heights, lerp(s.t, s.t1, u), aspect); cameras.push([cam.position.x, cam.position.z]); } }
  // free: eşyanın durduğu ve birinin oturacağı yerler; mobilya oralara gelebilir (eşya masanın üstüne konur, oturan sandalyeye bağlanır).
  const free = C.names.flatMap((n) => { const a = C.actors[n]; return a.isProp ? [a.start, ...a.attach.filter((e) => e.at).map((e) => e.at)] : a.spec.kind !== 'person' ? [] : a.sits.filter(([, v, on]) => v && on !== 'ground').map(([t]) => a.moves.findLast((m) => m.t1 <= t + 0.05)?.to ?? a.start); });
  const near = C.names.flatMap((n) => { const a = C.actors[n]; return a.vis.some(([, v]) => v > 0) ? a.moves.filter((m) => m.door == null && onRest(m)).map((m) => m.to) : []; });
  return { actors, cameras, free, near };
}
/** Bir pozun kapladığı uç noktalar: ayak ve baş (yana ± yarı en); devrilen, eğilen ve zıplayan gövdeyle birlikte. Yerel uzayda. Saf. */
function extent(C, n, p, h, r, out) {
  const k = C.actors[n].spec.scale ?? 1, y0 = p.y * k + groundAt(C, p.x, p.z), st = Math.sin(p.tilt), ct = Math.cos(p.tilt), lx = -st, ly = ct * Math.cos(p.lean), lz = ct * Math.sin(p.lean), sn = Math.sin(p.rotY), cs = Math.cos(p.rotY);
  out.push([p.x, y0, p.z, r], [p.x + (lx * cs + lz * sn) * h, y0 + ly * h, p.z + (-lx * sn + lz * cs) * h, r]);
  return out;
}
/**
 * Hareketin tamamını kadraja alır: çekim boyunca zıplama, devrilme ve havada uçan eşya izlenir; bir uç kadrajdan taşıyorsa kadraj önce
 * yukarı kaydırılır, yetmezse kamera geri çekilir (çekim boyunca sabit). Dururken zaten taşan yer (yakın çekimde gövde) sayılmaz. Döner: { zoom, lift } ya da null.
 */
function motionFit(C, shot, heights, aspect) {
  if (shot.frame === 'over') return null;
  const one = shot.frame === 'one', cam = new THREE.PerspectiveCamera(50, aspect), who = (one && !shot.pair ? shot.on.slice(0, 1) : shot.on).filter((n) => C.actors[n]), len = shot.t1 - shot.t, N = clamp(Math.ceil(len / 0.1), 4, 60), S = [];
  const flights = one ? [] : C.names.flatMap((n) => C.actors[n].attach.filter((e, i, l) => e.flight && e.t < shot.t1 && e.t + e.flight > shot.t && (who.includes(e.to) || who.includes(l[i - 1]?.to))).map((e) => ({ n, e })));
  for (let k = 0; k <= N; k++) {
    const t = lerp(shot.t, shot.t1, k / N), P = [];
    for (const n of who) {
      const p = poseBase(C, n, t, null, null, true), h = heights[n], r = C.radii?.[n] ?? 0.5;
      const rear = p.act && QUAD_KINDS.includes(C.actors[n].spec.kind) && ['cheer', 'clap', 'hug'].includes(p.act.type) ? p.act.env * 0.42 : 0; // arka ayaklarına kalkan hayvan uzar
      if (p.visible && rear > 0.05 && !one) { P.push([[p.x, groundAt(C, p.x, p.z) + h * (1 + rear), p.z, r], null]); continue; }
      if (!p.visible || (p.y < 0.05 && Math.abs(p.tilt) < 0.4 && (p.squat /* yerden eşya almak için çömelen küçülür, devrilmez: kadraj geri çekilmez */ || Math.abs(p.lean) < 0.6))) continue;
      const rest = extent(C, n, { ...p, y: 0, tilt: 0, lean: 0 }, h, r, []);
      extent(C, n, p, h, r, []).forEach((v, i) => { if (!one || i) P.push([v, rest[i]]); });
    }
    for (const { n, e } of flights) if (t > e.t && t < e.t + e.flight) { const p = poseOf(C, n, t), v = [p.x, p.y + heights[n] + groundAt(C, p.x, p.z), p.z, heights[n] / 2]; P.push([v, null]); }
    if (P.length) S.push([t, P]);
  }
  if (!S.length) return null;
  // Taşma: kadraj kenarının (pay düşülmüş) dışında kalan miktar. Aşağıda yazıya yer kalsın diye alt pay daha geniştir.
  const over = (v) => { _v.set(v[0], v[1], v[2]).project(cam); if (_v.z > 1) return 9; const rx = v[3] / (cam.userData.focus * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * aspect); return Math.max(0, Math.abs(_v.x) + rx * 0.7 - 0.98, _v.y - 0.95, -0.94 - _v.y); };
  // Dururken de taşan pay (yakın çekimde başın tepesi) ilk kadraja göre bir kez ölçülür: her adayla yeniden ölçülseydi kişiyi kadrajdan bütünüyle çıkaran aday kusursuz sayılırdı.
  for (const e of S) { aimCamera(cam, { ...shot, fix: null }, C, heights, e[0], aspect); cam.updateMatrixWorld(); for (const q of e[1]) q[2] = q[1] ? over(q[1]) : 0; }
  const feet = who.filter((n) => !C.actors[n].isProp), miss = (fix) => {
    let worst = 0;
    for (const [t, P] of S) {
      aimCamera(cam, { ...shot, fix }, C, heights, t, aspect); cam.updateMatrixWorld();
      for (const [v, , spare] of P) worst = Math.max(worst, over(v) - spare);
      if (fix && !one) for (const n of feet) { const L = locate(C.actors[n], t); worst = Math.max(worst, -0.9 - _v.set(L.x, groundAt(C, L.x, L.z), L.z).project(cam).y); } // yukarı kayarken ayaklar kadrajda kalır
    }
    return worst;
  };
  let best = miss(null), pick = null;
  if (best < 0.02) return null;
  for (let z = 0; z <= (one ? 12 : 22); z++) for (let l = 0; l <= 8 + z; l++) {
    const fix = { zoom: 1 + z * 0.06, lift: l * 0.06 }, m = miss(fix);
    if (m < 0.02) return fix;
    if (m < best - 1e-3) { best = m; pick = fix; }
  }
  return pick;
}
/** Başlığın boyu (kadraj birimi; kadraj yüksekliği 2). */
const titleRows = (text) => { const R = String(text).split(/\s*\n\s*/).filter(Boolean); return R.length ? R : [' ']; }; // "\n": başlık elle satırlara bölünür
const longest = (R) => R.reduce((m, r) => Math.max(m, r.length), 0);
const titleSize = (text, aspect) => { const R = titleRows(text); return Math.min([0.3, 0.23, 0.17][R.length - 1] ?? 0.5 / R.length, (aspect * 1.7) / Math.max(4, longest(R))); };
/** Başlığın satırlarının taban çizgileri (ekran birimi, yukarıdan aşağı): tek satır 0,6'dadır; fazlası çevresine dağılır, üst kenara değmez. */
const titleBases = (text, size, aspect = 1) => { const n = titleRows(text).length, top = Math.min(0.6 + (n - 1) * size * 0.6, (aspect < 0.7 ? 0.81 /* dikey video: en üstteki şeride uygulama kendi düğmelerini çizer (denetim: text-under-ui) */ : 0.88) - size * 0.75); return Array.from({ length: n }, (_, i) => (n === 1 ? 0.6 : top - i * size * 1.06)); };
/**
 * Uzun başlık kendiliğinden satırlara bölünür: tek satırda okunmayacak kadar küçülecekse (veriyle gelen uzun bir ad, dik kadrajda uzun bir cümle)
 * sözcükler iki ya da üç dengeli satıra dağıtılır ve yazı büyür. Elle bölünmüş ("\n") ve zaten okunaklı başlığa dokunulmaz.
 */
/** Bölüm kartının başlık boyutu (ekran birimi). */
const cardSize = (text, aspect) => { const R = titleRows(text); return Math.min(0.26, 1.1 / R.length, (aspect * 1.6) / Math.max(4, longest(R))); };
const TITLE_SMALL = 0.085;
function wrapTitle(text, aspect, sizeOf = titleSize) {
  const s = String(text);
  if (s.includes('\n') || sizeOf(s, aspect) >= TITLE_SMALL) return s;
  const W = s.trim().split(/\s+/);
  if (W.length < 2) return s;
  const len = (a, b) => W.slice(a, b).join(' ').length;
  // n satıra bölünüş: en uzun satırı en kısa olan (sözcükler sırasını korur). cut[k][i]: ilk i sözcüğün k satıra en iyi bölünüşünde son satırın başı.
  const split = (n) => {
    const best = [[0]], cut = [[0]];
    for (let i = 1; i <= W.length; i++) { best[0][i] = Infinity; }
    for (let k = 1; k <= n; k++) {
      best[k] = [Infinity]; cut[k] = [0];
      for (let i = 1; i <= W.length; i++) {
        best[k][i] = Infinity; cut[k][i] = 0;
        for (let a = k - 1; a < i; a++) { const m = Math.max(best[k - 1][a], len(a, i)); if (m < best[k][i]) { best[k][i] = m; cut[k][i] = a; } }
      }
    }
    const rows = [];
    for (let k = n, i = W.length; k >= 1; k--) { const a = cut[k][i]; rows.unshift(W.slice(a, i).join(' ')); i = a; }
    return rows;
  };
  let best = s, size = sizeOf(s, aspect);
  for (let n = 2; n <= Math.min(4, W.length) && size < 0.15; n++) { // yeterince büyüdüyse daha çok satıra bölünmez
    const t = split(n).join('\n'), z = sizeOf(t, aspect);
    if (z > size * 1.15) { best = t; size = z; }
  }
  return best;
}
/** Çok satırlı başlık: textLetters gibi harf harf bir grup; her harfin satırı userData.y0'dadır (taban, ilk satıra göre). */
function titleLetters(text, size, o) {
  const R = titleRows(text), base = titleBases(text, size);
  if (R.length === 1) return textLetters(R[0], { ...o, size });
  const g = new THREE.Group(); let i = 0, width = 0;
  R.forEach((row, k) => { const L = textLetters(row, { ...o, size }); width = Math.max(width, L.userData.width); for (const m of [...L.children]) { m.userData.i = i++; m.userData.y0 = base[k] - base[0]; m.position.y = m.userData.y0; g.add(m); } });
  Object.assign(g.userData, { width, count: i, text: R.join(' ') });
  return g;
}
/**
 * Grup çekiminde başlık varsa başlar (saç ve şapkayla) onun bandının altında kalır: kadraj yukarı kayar, yetmezse kamera geri çekilir (çekim
 * boyunca sabit). tops(t) → o anda başların tepe noktaları [[x, y, z]]. fix: motionFit'in ya da açı aramasının sonucu. Döner: yeni fix.
 */
function titleFit(C, shot, fix, heights, aspect, tops) {
  if (shot.frame === 'over') return fix;
  const one = shot.frame === 'one';
  const on = C.titles.filter((T) => T.t < shot.t1 - 0.05 && T.t + T.dur > shot.t + 0.05);
  if (!on.length) return fix;
  const cam = new THREE.PerspectiveCamera(50, aspect), feet = shot.on.filter((n) => C.actors[n]), S = [];
  for (const T of on) {
    const size = titleSize(T.text, aspect), a = Math.max(shot.t, T.t), b = Math.min(shot.t1, T.t + T.dur), low = titleBases(T.text, size, aspect).at(-1), wide = Math.max(longest(titleRows(T.text)) * size * 0.38, (T.sub?.length ?? 0) * 0.026) / aspect + 0.04;
    for (const u of [0.1, 0.35, 0.6, 0.85]) { const t = lerp(a, b, u); S.push({ t, wide, floor: low - (T.sub ? size * 0.8 + 0.05 : size * 0.1) - 0.03, P: tops(t) }); }
  }
  const miss = (f) => { // en kötü taşma: başın banda girdiği ya da ayağın kadrajdan çıktığı miktar
    let head = 0, foot = 0;
    for (const { t, wide, floor, P } of S) {
      aimCamera(cam, { ...shot, fix: f }, C, heights, t, aspect); cam.updateMatrixWorld();
      for (const p of P) { _v.set(p[0], p[1], p[2]).project(cam); if (Math.abs(_v.x) < wide + (p[3] ?? 0) / (cam.userData.focus * Math.tan(deg(cam.fov / 2)) * aspect)) head = Math.max(head, _v.y - floor); }
      if (one) { for (const p of P) foot = Math.max(foot, -0.15 - _v.set(p[0], p[1], p[2]).project(cam).y); continue; } // tek kişilik çekimde yüz kadrajın alt yarısına kaçmaz
      for (const n of feet) { const L = locate(C.actors[n], t); foot = Math.max(foot, -0.92 - _v.set(L.x, groundAt(C, L.x, L.z), L.z).project(cam).y); }
    }
    return [head, foot];
  };
  if (miss(fix)[0] <= 0) return fix;
  let best = Infinity, pick = fix;
  for (let z = 0; z <= 16; z++) for (let l = 0; l <= 14; l++) {
    const f = { ...fix, zoom: (fix?.zoom ?? 1) * (1 + z * 0.05), lift: (fix?.lift ?? 0) + l * 0.04 }, [h, g] = miss(f);
    if (h <= 0 && g <= 0) return f;
    if (h + g < best - 1e-3) { best = h + g; pick = f; }
  }
  return pick;
}
const deg = THREE.MathUtils.degToRad;
const FACE_GRID = [-1, -0.5, 0, 0.5, 1].flatMap((x) => [[x, 0.55], [x, -0.45]]); // yüzde sınanan noktalar (yüzün yarı eni ve boyu cinsinden)
const tris = (o) => (o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) / 3;
const actorOf = (o) => { for (let p = o; p; p = p.parent) if (p.userData.actor) return p; return null; };
/** Çok köşeli bir oyuncu parçasının (insan: baş, saç, giysi) yerine, kutusunu dolduran kaba bir elipsoit: ışın sınaması ucuz kalır. */
let ball = null;
function standIn(o) {
  ball ??= new THREE.SphereGeometry(1, 16, 12);
  const b = new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position), m = new THREE.Mesh(ball);
  b.getCenter(m.position); b.getSize(m.scale).multiplyScalar(0.48).addScalar(1e-4); m.updateMatrix();
  m.matrixWorld.multiplyMatrices(o.matrixWorld, m.matrix); m.parent = o; // yalnız kime ait olduğu okunsun diye: sahneye eklenmez
  return m;
}
/** Yüzü örtebilecek ağlar: görünen, derinliğe yazan katılar (zemin, gök, hava ve ağır dekor sayılmaz). */
function solids(root) {
  const list = [];
  root.traverseVisible((o) => {
    if (!o.isMesh || o.userData.isOutline || o.isSkinnedMesh || !o.geometry?.attributes.position) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, n = tris(o);
    if (!m || m.transparent || m.depthWrite === false || m.side === THREE.BackSide || m.isShaderMaterial || (o.isInstancedMesh && o.count * n > 60000)) return;
    if (n <= 6000) list.push(o); else if (actorOf(o)) list.push(standIn(o));
  });
  return list;
}
/**
 * Çekimin kamerasını yerleştirir. Önce hareket kadraja sığdırılır (motionFit); sonra, bir adımın çoğunda oyuncunun yüzü başka bir oyuncunun,
 * eşyanın, dekorun ya da (dünyada) bir gövdenin arkasında kalıyorsa açı, yükseklik ve uzaklık en küçük değişiklikle, çekim boyunca sabit
 * olarak kaydırılır. Yüzler gerçek ağlara ışın atılarak sınanır (denetimle aynı işlev: lint.js → faceHit). Döner: fix ya da null.
 */
function composeShot(shot, C, { W, heights, aspect, chars, scene, crew, apply, prev = null, next = null }) {
  const fit = motionFit(C, shot, heights, aspect), cam = new THREE.PerspectiveCamera(50, aspect), over = shot.frame === 'over', one = shot.frame === 'one', type = shot.type ?? 'full';
  const who = shot.on.filter((n) => C.actors[n]).slice(...(over ? [1, 2] : one && !shot.pair ? [0, 1] : [0])), people = who.filter((n) => !C.actors[n].isProp && chars[n].root.userData.head);
  const _t = new THREE.Vector3(), tops = (t, list = people) => { // başların o andaki gerçek tepesi: baş grubunun içindeki saç, kulak ve şapka da sayılır
    apply(t, start); (W ? W.stage : scene).updateMatrixWorld(true);
    return list.filter((n) => chars[n].root.visible !== false).map((n) => {
      const head = chars[n].root.userData.head, box = new THREE.Box3(), L = locate(C.actors[n], t), r = C.radii?.[n] ?? 0.5;
      if (!head.isBone) head.traverseVisible((o) => { if (!o.isMesh || !o.geometry?.attributes.position || o.geometry.type === 'PlaneGeometry' || o.material?.opacity < 0.05) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(new THREE.Box3().copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); });
      if (box.isEmpty()) return [L.x, groundAt(C, L.x, L.z) + heights[n] * 1.03, L.z, r * 0.7];
      box.getCenter(_t); _t.y = box.max.y; if (W) W.toLocal(_t);
      return [_t.x, _t.y, _t.z, r * 0.7];
    });
  }, titled = (f) => titleFit(C, shot, f, heights, aspect, tops);
  const mixed = (c) => (c ? { ...fit, ...c, zoom: (fit?.zoom ?? 1) * (c.zoom ?? 1) } : fit), view = (c, t) => { aimCamera(cam, { ...shot, fix: mixed(c) }, C, heights, t, aspect); return cam.userData.eye; };
  // Yakın çekimde arkadaki biri: başı kadrajın üst kenarında kesiliyorsa (çenesi içeride, tepesi dışarıda) kamera en çok onda dört geri çekilir;
  // o kadarı yetmiyorsa kadraj olduğu gibi kalır (kişi zaten büyük ölçüde dışarıdadır). Yazılmış zoom'a dokunulmaz.
  const others = Object.keys(C.actors).filter((n) => !who.includes(n) && !C.actors[n].isProp && chars[n]?.root.userData.head && !chars[n].root.userData.head.isBone);
  const sliced = (f, lim = 0.99) => { let cut = 0; for (const u of [0.2, 0.5, 0.8]) { const t = lerp(shot.t, shot.t1, u), T = tops(t, others); aimCamera(cam, { ...shot, fix: f }, C, heights, t, aspect); cam.updateMatrixWorld();
    for (const [x, y, z, r] of T) { const c = _v.set(x, y, z).project(cam); if (c.z > 1 || Math.abs(c.x) > 0.92) continue; const hi = c.y, lo = _v.set(x, y - r * 0.9, z).project(cam).y; if (lo < 0.9 && hi > lim) cut++; } } return cut; };
  const whole = (f) => { if (!one || shot.zoom != null || !others.length || !sliced(f)) return f; for (const z of [1.1, 1.2, 1.3, 1.4]) { const g = { ...f, zoom: (f?.zoom ?? 1) * z }; if (!sliced(g, 0.965)) return crumbs(null, g) > crumbs(null, f) + 0.15 ? f /* geri çekilince kenardan kesik bir baş giriyorsa olduğu gibi kalır */ : g; } return f; };
  // Dar kadrajda tek kişi: baş gövdenin üstünde değilse (oturan, öne eğilen, hayvan) kadraj gerçek başa ortalanır, yoksa yüz kenardan taşar.
  const centred = (f) => {
    if (!one || shot.pair || aspect >= 1.05 || !people.length) return f;
    const at = []; for (const u of [0.15, 0.5, 0.85]) { const t = lerp(shot.t, shot.t1, u), P = tops(t); aimCamera(cam, { ...shot, fix: f }, C, heights, t, aspect); cam.updateMatrixWorld(); for (const p of P) at.push(_v.set(p[0], p[1], p[2]).project(cam).x); }
    const x = at.reduce((s, v) => s + v, 0) / Math.max(1, at.length); return Math.abs(x) < 0.12 ? f : { ...f, pan: (f?.pan ?? 0) + clamp(x - Math.sign(x) * 0.08, -0.7, 0.7) };
  };
  // Örnek anlar: çekimin geçtiği her adımdan beşer an (adımın başındaki dönüşler dışında).
  const steps = C.steps.map((s) => [Math.max(s.t, shot.t), Math.min(s.t1, shot.t1)]).filter(([a, b]) => b - a > 0.05), times = steps.flatMap(([a, b], k) => [0.22, 0.4, 0.58, 0.76, 0.94].map((u) => [lerp(a, b, u), k]));
  const base = view(null, lerp(shot.t, shot.t1, 0.5)), start = { ...base }, eye = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), R = new THREE.Vector3();
  let list = [null];
  const hidden = () => { // [aday][adım][kişi] → yüzün örtülü payı (0–1)
    const H = list.map(() => steps.map(() => people.map(() => 0)));
    if (!people.length) return H;
    for (const [t, k] of times) {
      apply(t, start); (W ? W.stage : scene).updateMatrixWorld(true);
      const all = solids(crew ?? scene), inside = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
      people.forEach((n, i) => {
        if (chars[n].root.visible === false) return;
        // Kendi elindeki (ya da ağzındaki) eşya yüzü örtse de oyunun parçasıdır: kamera ondan kaçmaz.
        const held = C.actors[n].holds.filter(([s]) => s <= t).at(-1)?.[1], M = held && chars[held] ? all.filter((o) => !inside(o, chars[held].root)) : all;
        const head = chars[n].root.userData.head, size = heights[n] * (over || one ? 0.21 : 0.13) * (W ? W.unit : 1);
        head.getWorldPosition(P);
        if (!head.isBone) P.y += size * 0.4;
        list.forEach((c, j) => {
          eye.copy(view(c, t)); if (W) W.toWorld(eye);
          R.set(P.z - eye.z, 0, eye.x - P.x).normalize();
          let hit = 0;
          for (const [x, y] of FACE_GRID) { Q.copy(P).addScaledVector(R, x * size); Q.y += y * size; if (faceHit(eye, Q, M, chars[n].root, x === 0, true)) hit += 1 / FACE_GRID.length; }
          H[j][k][i] += hit / 5;
        });
      });
    }
    return H;
  };
  const faces = (H, free) => H.reduce((s, row) => s + row.reduce((q, h) => q + Math.max(0, h - free) * 5, 0) / Math.max(1, people.length), 0) / Math.max(1, steps.length);
  // Açılan kapı: kamera kapının duvarının dışına çıkmaz (duvar gizlenmesin); çekimde kapı oynuyorsa ya da biri geçiyorsa duvara yandan değil karşıdan bakar.
  const walls = (W?.raw.doors ?? []).filter((d) => !d.kind).map((d, i) => ({ ...d, busy: C.doorMoves.some((m) => m.door === i && m.t0 < shot.t1 + 0.3 && m.t1 > shot.t - 0.3) || C.names.some((n) => C.actors[n].moves.some((m) => m.door === i && m.t0 < shot.t1 && m.t1 > shot.t)) })).filter((d) => d.live);
  // Kapıyı iten ya da çeken eşiktedir: kamera onu duvarın ardında bırakmaz, kapı boşluğundan görür (bakış çizgisi duvarı boşluğun içinde keser).
  const sill = (e, t) => { let s = 0; for (const n of who) { const a = C.actors[n], L = locate(a, t), D = doorShift(C, a, t, L), d = D && C.doors[D[3].arg.door]; if (!d || d.kind) continue; const px = L.x + D[0] - d.x, pz = L.z + D[1] - d.z, pv = px * d.n[0] + pz * d.n[1] - 0.12, ev = (e.x - d.x) * d.n[0] + (e.z - d.z) * d.n[1]; if (pv >= 0) continue; if (ev <= 0.25) { s += 9; continue; } const pu = px * d.t[0] + pz * d.t[1], eu = (e.x - d.x) * d.t[0] + (e.z - d.z) * d.t[1], u = pu + (eu - pu) * (-pv / (ev - pv)); s += 9 * clamp(-pv / 0.2) * clamp((Math.abs(u) - d.w / 2 + 0.34) / 0.2); } return s; };
  // Buzdolabı açılır, kapanır ya da açık dururken önündeki çekilir: kamera kulp yanında durur (kapak ve önündeki kişi içini kapatmaz, yan duvar kadrajda kalır).
  const cold = (W ? C.doors : []).filter((d, i) => d.kind === 'fridge' && [shot.t, shot.t1].some((t) => doorsAt(C, t)[i] > 0) && who.some((n) => { const L = locate(C.actors[n], lerp(shot.t, shot.t1, 0.5)); return Math.hypot(L.x - d.x, L.z - d.z) < 2.2; }) || (d.kind === 'fridge' && C.doorMoves.some((m) => m.door === i && m.t0 < shot.t1 && m.t1 > shot.t)));
  const chill = (e) => cold.reduce((s, d) => { const x = e.x - d.x, z = e.z - d.z, f = Math.atan2(-d.s * (x * d.t[0] + z * d.t[1]), x * d.n[0] + z * d.n[1]); return s + 4 * clamp((0.62 - f) / 0.6) + 4 * clamp((f - 1.15) / 0.3); }, 0); // f: kapağın dikmesinden kulp yanına açı
  const beyond = (e, t) => { let s = (C.doorMoves.length ? sill(e, t) : 0) + (cold.length ? chill(e) : 0); for (const d of walls) { if ((e.x - d.x) * d.n[0] + (e.z - d.z) * d.n[1] < 0.25) s += 8; else if (d.busy) { const L = who.map((n) => spot(C, n, t)), vx = L.reduce((q, p) => q + p.x, 0) / L.length - e.x, vz = L.reduce((q, p) => q + p.z, 0) / L.length - e.z; s += 2.5 * (1 - clamp(-(vx * d.n[0] + vz * d.n[1]) / (Math.hypot(vx, vz) || 1) / 0.6)); } } return s; };
  // Yatakta yatan: yorgan kubbesi, ayakucu ve başucu ağır oda ağlarındadır, ışınla sınanmaz; yatağın biçiminden hesaplanır. Yüz başucunun önünde, sırtının karşı yanına dönüktür:
  // kamera ayakucundan ancak yukarıdan (≥ 38°), yüzünün yanından alçaktan da görür; başucunun arkasından hiç görmez.
  const napOf = (n, t) => { const a = C.actors[n]; if (!a.naps?.length || !W) return null; const q = resting(a, t); return q.flat > 0.5 && q.bed ? q : null; }, lying = (list, t) => list.some((n) => napOf(n, t)), bedless = W && { ...W, trunks: W.trunks.filter((o) => o.name !== 'the bed') };
  const pillow = (n, q) => { const u = q.yaw + Math.PI / 2, l = (C.actors[n].seatDims?.len ?? 1.4) * 0.42; return { x: q.bed.x - Math.sin(u) * l, z: q.bed.z - Math.cos(u) * l, y: q.bed.h + 0.12 + Math.sin(q.bed.rise ?? 0) * l, u }; };
  const nightCost = (c, t) => { const e = view(c, t); let s = 0, bed = 0; for (const n of who) { const q = napOf(n, t); if (!q) { const a = C.actors[n], b = bodyAt(a, t); if (!a.isProp && who.length < 4 && visibleAt(a, t)) { cam.updateMatrixWorld(); for (const u of [0.15, 0.75]) { _v.set(b.x, heights[n] * u, b.z).project(cam); s += 2 * clamp((Math.abs(_v.x) + (C.radii?.[n] ?? 0.4) / (Math.hypot(e.x - b.x, e.z - b.z) * Math.tan(deg(cam.fov / 2)) * aspect) - 0.92) / 0.2) + (u > 0.5 ? 2 * clamp((_v.y - 0.85) / 0.2) : 0); } } continue; } /* yatağın başındaki kişi de tam görünür */ const f = pillow(n, q), dx = e.x - f.x, dz = e.z - f.z, foot = dx * Math.sin(f.u) + dz * Math.cos(f.u), side = dz * Math.sin(f.u) - dx * Math.cos(f.u), d = Math.hypot(dx, dz) || 1e-3, off = Math.abs(Math.atan2(side, foot)); bed += 2 * clamp((lerp(who.length > 1 && q.bed.rise ? lerp(0.5, 0.2, clamp(q.bed.rise / 0.6)) /* üst gövdesi kalkık yatanın yüzü ayakucundan, olağan kamera boyundan görünür */ : 0.78, 0.2, smoothstep(0.9, 1.5, off)) - (e.y - f.y) / d) / 0.5) + 6 * clamp((-0.2 - foot) / 0.3) + 0.8 * clamp((-0.1 - side / d) / 0.7); cam.updateMatrixWorld(); _v.set(f.x, f.y, f.z).project(cam); bed += 3 * clamp((Math.max(Math.abs(_v.x), Math.abs(_v.y)) - 0.8) / 0.2); /* yastıktaki baş kadrajdadır: kadraj ayağının bastığı yere göre kurulur */ } return (s + bed) / who.length; };
  const trunks = (c) => { if (!W) return 0; let s = 0; for (const u of SAMPLES) { const t = lerp(shot.t, shot.t1, u); s += beyond(view(c, t), t) + (lying(who, t) ? nightCost(c, t) : 0) + viewCost(lying(who, t) ? bedless : W, view(c, t), who.map((n) => { const N = napOf(n, t); if (N) { const f = pillow(n, N); return { x: f.x, z: f.z, y: f.y - 0.1, h: 0.2, r: 0.16 }; } const L0 = locate(C.actors[n], t), D = C.doorMoves.length ? doorShift(C, C.actors[n], t, L0) : null, L = D ? { x: L0.x + D[0], z: L0.z + D[1] } : L0; return { x: L.x, z: L.z, y: W.ground(L.x, L.z), h: heights[n], r: C.radii[n] }; })); } return s / SAMPLES.length; };
  // Asılı lamba: kamerayla yüz arasında kalıp alnı kapatmaz; yakın çekimde yanan lamba başın hemen ardında da durmaz (parıltısı alnı ve saçı yıkar, şapka gibi görünür). Lamba ağır oda
  // ağının içindedir, ışınla sınanmaz.
  const lamps = W?.raw.hung ?? [], lit = lamps.length ? [0.1, 0.5, 0.9].map((u) => lerp(shot.t, shot.t1, u)).map((t) => [t, people.filter((n) => visibleAt(C.actors[n], t) && !asleepAt(C.actors[n], t)).map((n) => figureAt(C, n, t, heights).find((p) => p.head)).filter(Boolean)]) : [];
  const veiled = (c) => { let s = 0; for (const [t, F] of lit) { view(c, t); cam.updateMatrixWorld(); cam.getWorldDirection(_d); for (const h of F) { const f = plate(cam, h.x, h.z, h.r, h.y0, h.y1, aspect); if (f) s += lampOver(cam, f, lamps, aspect, one ? 1 : 0) / F.length; } } return lit.length ? (clamp(s / lit.length / 0.3) * 1.5) : 0; };
  // Kadrajda olmayan oyuncu ya tümüyle görünür ya hiç: kenarda yarım kalan gövde, tek başına bir burun ya da kesik bir baş göze batar.
  const rest = shot.frame === 'track' ? [] : C.names.filter((n) => !C.actors[n].isProp && !shot.on.includes(n)), own = aspect < 1.05 && !one && !over ? people : [], W2 = rest.length || own.length ? [0.04, 0.2, 0.36, 0.52, 0.68, 0.84, 0.98].map((u) => lerp(shot.t, shot.t1, u)) : [];
  const quads = new Map();
  const strays = (c) => {
    let s = 0;
    for (const t of W2) { view(c, t); cam.updateMatrixWorld(); for (const n of [...own, ...rest]) if (visibleAt(C.actors[n], t)) { const L = locate(C.actors[n], t), S = C.actors[n].shape; let v = Math.max(...[0.9, 1.25].map((k) => cutBy(cam, L, groundAt(C, L.x, L.z), heights[n], (C.radii?.[n] ?? 0.5) * k, aspect))); if (S?.nose) { /* dört ayaklı uzundur: ortası kadrajın dışındayken başı kenardan içeri uzanır (tek başına bir kafa). Başının ve gövdesinin noktalarından kadraja girenlerin payı ölçülür: ya hepsi içeride ya hepsi dışarıda olmalı */ const key = `${n}|${t}`; let Q = quads.get(key); if (!Q) { const ps = poseOf(C, n, t), y = ps.rotY, g = groundAt(C, L.x, L.z), at = (k, h) => [L.x + Math.sin(y) * k, g + heights[n] * h, L.z + Math.cos(y) * k]; let head = null; try { head = C.snouts?.[n]?.at?.(ps) ?? null; } catch { head = null; } quads.set(key, (Q = [...(head ?? [at(S.nose, 0.6), at(S.head ?? S.nose * 0.6, 0.8)]), at(0, 0.5), at(-(S.tail ?? S.nose) * 0.8, 0.4)])); } let inside = 0; for (const q of Q) { _v.set(q[0], q[1], q[2]).project(cam); if (_v.z < 1 && _v.z > -1 && Math.abs(_v.x) < 0.98 && Math.abs(_v.y) < 1.02) inside++; } const seen = inside / Q.length; v = Math.max(v, seen > 0.93 || seen < 0.03 ? 0 : 1); } s += v; } }
    return W2.length ? s / W2.length : 0;
  };
  // Tek kişilik çekimin kenarındaki komşu: kesik bir baş ya da başı kadrajın üstünde kalan bir gövde. Başı tümüyle içeride ya da gövdesi tümüyle dışarıda olmalıdır.
  const near = one && !shot.pair && people.length === 1 ? rest.filter((n) => !QUAD_KINDS.includes(C.actors[n].spec.kind) && heights[who[0]] > heights[n] * 0.6 /* yerdeki hayvanın yanında yalnız bacakları görünen kişi olağandır */) : [];
  const crumbs = (c, fix /* verilirse aday değil, bitmiş kadraj ölçülür */) => {
    if (!near.length) return 0; let s = 0;
    for (const t of W2) { if (fix !== undefined) aimCamera(cam, { ...shot, fix }, C, heights, t, aspect); else view(c, t); cam.updateMatrixWorld(); cam.getWorldDirection(_d);
      for (const n of near) if (visibleAt(C.actors[n], t)) {
        const q = spot(C, n, t), g = groundAt(C, q.x, q.z), top = g + heights[n] - (q.low ?? 0), hr = C.portraits?.[n] ? C.portraits[n].head / 2 : Math.min(toonHead(C.actors[n]), heights[n] * 0.3), H = plate(cam, q.x, q.z, hr, top - 2 * hr, top, aspect), B = plate(cam, q.x, q.z, (C.radii?.[n] ?? 0.5) * 0.7, g, top - 2 * hr, aspect);
        const inside = (p) => (p ? Math.max(0, Math.min(1, p.x1) - Math.max(-1, p.x0)) * Math.max(0, Math.min(1, p.y1) - Math.max(-1, p.y0)) : 0), area = H ? (H.x1 - H.x0) * (H.y1 - H.y0) : 1, seen = inside(H) / area;
        s += seen > 0.04 ? clamp((0.95 - seen) / 0.25) * clamp(area / 0.12) : clamp((inside(B) / 4 - 0.015) / 0.06);
      } }
    return s / W2.length;
  };
  // Küçük bir örtülme çekimi yerinden oynatmaz; oynatılacaksa yüzün tamamını açan yer aranır.
  // Karton setlerde önde duran ağaç ya da mantar: resmin altını ya da bir gövdeyi kapatmaz (dünyalarda bunu viewCost görür).
  const front = (c) => { if (!C.decor?.length || one || over || shot.frame === 'track') return 0; let s = 0; for (const u of [0.06, 0.35, 0.65, 0.94]) { const t = lerp(shot.t, shot.t1, u); view(c, t); cam.updateMatrixWorld(); const F = foreground(cam, C.decor, standingOf(C, who, heights, t), aspect); s += Math.max(0, F.frame - 0.1) * 4 + Math.max(0, F.body - 0.15) * 3; } /* kenardan giren bir dal derinlik verir; ancak çoğu sayılır */ return s / 4; };
  // Konuşan kişi: grup çekiminde sırtı kameraya dönükse kamera onun yüzünü görecek yana geçer (sahnenin önünde durup arkadakiyle konuşan kişi).
  const star = (n, t) => { const a = C.actors[n]; return a.lines.some((l) => t > l.start && t < l.end) ? 1 : 0; } /* tepkiler için kamera değil oyuncu döner (bkz. planOpen) */, stars = one || over || shot.frame === 'track' || shot.az != null ? [] : times.flatMap(([t]) => people.map((n) => [n, t, star(n, t)]).filter((q) => q[2] && visibleAt(C.actors[q[0]], t) && !asleepAt(C.actors[q[0]], t))).map(([n, t, w]) => { const p = poseBase(C, n, t, null, null, true); return [p.x, p.z, p.rotY + p.headYaw, t, w]; });
  const averted = (c) => { if (!stars.length) return 0; let s = 0, N = 0; for (const [x, z, y, t, w] of stars) { const e = view(c, t); s += w * clamp((Math.abs(wrap(y - Math.atan2(e.x - x, e.z - z))) - 1.55) / 0.5); N += w; } return s / N; };
  // Kalabalık: kadrajda birbirinin önünde duranlar (gövdelerin ekrandaki kutularından: ışın atmaz). Yazılmış çekim açısında aranmaz.
  const folk = one || over || shot.frame === 'track' ? [] : C.names.filter((n) => !C.actors[n].isProp && !['model', 'cutout'].includes(C.actors[n].spec.kind) /* biçimleri bilinmez */ && chars[n].root.userData.head), packs = folk.length < 2 ? [] : [0.12, 0.38, 0.64, 0.9].map((u) => lerp(shot.t, shot.t1, u)).map((t) => { const on = folk.filter((n) => visibleAt(C.actors[n], t) && !asleepAt(C.actors[n], t)); return { t, figs: on.map((n) => [n, figureAt(C, n, t, heights)]), want: people.filter((n) => on.includes(n)) }; }).filter((q) => q.want.length && q.figs.length > 1);
  const packed = (c) => { if (!packs.length) return 0; let s = 0; for (const q of packs) { view(c, q.t); cam.updateMatrixWorld(); s += pressed(pressOf(cam, q.figs, q.want, aspect), q.want.length); } return s / packs.length; };
  // Kadrajın dışında kalan: çekimde adı geçen ve ayakta duran herkesin başı resmin içindedir (yana dönen kamera, derinlikte dizilmiş iki kişiden birini dışarıda bırakabilir).
  const astray = (c) => { let s = 0, N = 0; for (const q of packs) { view(c, q.t); cam.updateMatrixWorld(); for (const [n, parts] of q.figs) { if (!q.want.includes(n)) continue; const h = parts.find((v) => v.head); if (!h) continue; _v.set(h.x, (h.y0 + h.y1) / 2, h.z).project(cam); N++; s += _v.z > 1 ? 1 : clamp((Math.max(Math.abs(_v.x), Math.abs(_v.y)) - 0.92) / 0.12); } } return N ? s / N : 0; };
  // Kadrajın düzeni: aranan açı, çekimin kendi açısında olmayan bir kusur getirmez: kesik ayak, kenarda yarım gövde, birinin ötekinden belirgin iri görünmesi, geniş mercek, dik bakış.
  // Uyuyanı ya da arkadakini göstermek için bunlardan biri ödenmez; eski kadraj kalır.
  const upright = one || over || shot.frame === 'track' || people.length < 2 ? [] : [0.1, 0.5, 0.9].map((u) => lerp(shot.t, shot.t1, u)).map((t) => [t, C.names.filter((n) => !C.actors[n].isProp && visibleAt(C.actors[n], t) && !asleepAt(C.actors[n], t)).map((n) => { const L = spot(C, n, t); return [L.x, groundAt(C, L.x, L.z), L.z, heights[n] - (L.low ?? 0), (C.radii?.[n] ?? 0.4) * 0.8, people.includes(n)]; })]);
  const stance = (c) => { let cut = 0, side = 0, ratio = 0, fov = 0, tilt = 0; for (const [t, L] of upright) { view(c, t); cam.updateMatrixWorld(); cam.getWorldDirection(_d); fov += cam.fov; tilt -= Math.asin(_d.y); let lo = 9, hi = 0; for (const [x, g, z, h, r, want] of L) { const f = plate(cam, x, z, r, g, g + h, aspect); if (!f) { side++; continue; } if (!want) { side += f.x1 < -0.97 || f.x0 > 0.97 ? 0.5 : Math.max(clamp((f.x1 - 0.97) / 0.06), clamp((-0.97 - f.x0) / 0.06)); continue; } /* çekimde adı geçmeyen ama görünen kişi de kenara itilmez */ cut += clamp((-0.93 - f.y0) / 0.08); side += Math.max(clamp((f.x1 - 0.97) / 0.06), clamp((-0.97 - f.x0) / 0.06)); lo = Math.min(lo, 1 / f.far); hi = Math.max(hi, 1 / f.far); } if (L.length > 1 && hi > 0) ratio += Math.log(hi / lo); } const N = upright.length || 1; return [cut / N, side / N, ratio / N, fov / N, tilt / N]; };
  const stance0 = upright.length ? stance(null) : null, spoilt = (c) => { if (!stance0) return 0; const v = stance(c).map((x, i) => x - stance0[i]); return 3 * Math.max(0, v[0]) + 3 * Math.max(0, v[1]) + 4 * clamp((v[2] - 0.12) / 0.4) + 2 * clamp((v[3] - 3) / 8) + 2 * clamp((v[4] - deg(8)) / deg(8)); };
  // 180° kuralı: bir önceki çekimle bunun arasında konuşan iki kişinin çizgisi geçilmez (denetimdeki ölçünün aynısı: motionlint.js → line).
  const chats = [], meet = (q, at, w) => {
    if (!q || shot.on.length > 2 || q.on.length > 2) return; const [u, v] = q.t < shot.t ? [q, shot] : [shot, q], talks = (n) => C.actors[n].lines.some((l) => l.start < v.t1 + 2 && l.end > u.t - 2), T = C.names.filter((n) => !C.actors[n].isProp && visibleAt(C.actors[n], at) && talks(n));
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const [a, b] = [T[i], T[j]]; if (![q, shot].every((s) => s.on.includes(a) || s.on.includes(b))) continue; const A = locate(C.actors[a], at), B = locate(C.actors[b], at), side = (e) => wrap(Math.atan2(e.x - (A.x + B.x) / 2, e.z - (A.z + B.z) / 2) - Math.atan2(B.x - A.x, B.z - A.z)); aimCamera(cam, q, C, heights, at, aspect); const s0 = Math.sin(side(cam.userData.eye)); if (Math.hypot(B.x - A.x, B.z - A.z) > 0.3 && Math.abs(s0) > 0.17) chats.push([side, Math.sign(s0), at, w]); }
  };
  meet(prev, shot.t, 1); if (one) meet(next, shot.t1, 0.7); // tek kişinin çekimi iki yandan da kurulabilir: arkasından gelen ikili çekimin tarafını da gözetir
  const crossed = (c) => { let v = 0, N = 0; for (const [side, s, at, w] of chats) { v += w * clamp((-Math.sin(side(view(c, at))) * s - 0.1) / 0.1); N += w; } return N ? v / N : 0; };
  const before = hidden()[0], behind = trunks(null) + front(null) + veiled(null);
  const half = strays(null), crumb = crumbs(null), lost = averted(null), fixed = shot.az != null && !shot.turnable, pack = fixed ? 0 : packed(null), cross = fixed ? 0 : crossed(null), gone = astray(null), blocked = faces(before, over || one ? 0.17 : 0.5) + behind >= 0.01;
  // Yatakta uyuyan: yüzü yorganın ve ayakucunun ardındadır, ancak yukarıdan görünür.
  const abed = !over && type !== 'low' && shot.elev < 20 && times.some(([t]) => lying(who, t));
  const wild = W && !W.raw.indoor && W.trunks.length > 20 /* orman: dalları ışın görmez, kamera ancak ağır bir örtülmede yerinden oynar */, tight = pack > (wild ? CROWD * 2.2 : CROWD), rough = blocked || half >= 0.12 || crumb >= 0.3 || lost >= 0.3;
  if (!rough && !tight && cross < 0.3) return titled(whole(centred(fit)));
  // Kalabalıktan kaçarken geri çekilen kamera: kişiler küçülür, bu da bir bedeldir.
  const span = (c) => { let s = 0; for (const q of packs) { const e = view(c, q.t); for (const n of q.want) { const L = locate(C.actors[n], q.t); s += Math.hypot(e.x - L.x, e.z - L.z) / q.want.length; } } return s; }, span0 = tight ? span(null) : 0, shrink = (c) => (tight ? 0.8 * Math.max(0, Math.log(span(c) / span0) - 0.08) : 0);
  const now = faces(before, 0) + behind + half * 0.9 + crumb * 0.9 + lost * 1.2 + pack * 0.9 + cross * 0.7 + gone * 12;
  // Adaylar: [aday, değişikliğin bedeli]. Elle verilen açı (az) dekor yüzünden değiştirilmez; yalnız dünyada, gövdeden kaçmak için.
  const opts = [];
  if (over) for (const side of [1, -1]) for (const off of [1, 1.35, 1.7, 0.7, 0.45, 2.1, 2.6, 3.2, 4]) for (const zoom of [1, 0.85, 1.2, 1.7, 2.3, 3]) opts.push([{ side, off, zoom }, Math.abs(Math.log(off)) * 0.5 + Math.abs(Math.log(zoom)) * 0.45 + (side < 0 ? 0.6 : 0)]);
  else for (const el of [0, 7, 14, -6]) for (const zoom of [1, 0.88, 1.14]) for (const d of shot.az != null && !W ? [0] : [0, 7, -7, 14, -14, 22, -22, 32, -32, 44, -44, ...(one ? [58, -58] : [])]) if (type !== 'low' || el <= 0) opts.push([{ az: deg(d), zoom, el: deg(el) }, Math.abs(deg(d)) * 0.6 + Math.abs(1 - zoom) * 1.2 + Math.abs(el) * 0.02]);
  if (half >= 0.12) for (const pan of [0.12, -0.12, 0.22, -0.22, 0.32, -0.32]) if (!over) for (const [zoom, d] of one ? [[1, 0], [0.9, 0], [1.12, 0], [1, 12], [1, -12]] : [[1, 0], [1.14, 0]]) if (!d || shot.az == null) opts.push([{ pan, zoom, az: deg(d) }, Math.abs(pan) * 0.9 + Math.abs(1 - zoom) * 1.2 + Math.abs(deg(d)) * 0.6]);
  // Kenarda kesik komşu kaldıysa kadraj biraz daha daralır (tek kişi) ya da komşuları da tümüyle alacak kadar açılır (boydan çekim).
  if (crumb >= 0.3 && shot.zoom == null) for (const el of [0, 8]) for (const d of shot.az != null ? [0] : [0, 10, -10, 22, -22, 36, -36, 50, -50]) for (const pan of [0, 0.14, -0.14]) opts.push([{ az: deg(d), zoom: 0.8, el: deg(el), ...(pan && { pan }) }, Math.abs(deg(d)) * 0.6 + 0.24 + Math.abs(pan) * 0.9 + el * 0.02]);
  if (half >= 0.5 && type === 'full' && who.length === 1 && shot.zoom == null) for (const zoom of [1.3, 1.5, 1.7]) for (const d of shot.az != null ? [0] : [0, 14, -14, 32, -32]) opts.push([{ az: deg(d), zoom }, Math.abs(deg(d)) * 0.6 + (zoom - 1) * 0.7]);
  if (lost >= 0.3 && W /* boyalı setin arkası ve yanı yoktur: orada kamera öne yakın kalır */) for (const el of [0, 7]) for (const zoom of [1, 1.14]) for (const d of [58, -58, 70, -70]) opts.push([{ az: deg(d), zoom, el: deg(el) }, Math.abs(deg(d)) * 0.6 + Math.abs(1 - zoom) * 1.2 + Math.abs(el) * 0.02]);
  if (tight) for (const el of W && !W.raw.indoor ? [0] /* ormanda yükselen kamera dalların içine girer */ : [0, 6, 10]) for (const zoom of [1, 1.12]) for (const d of [0, 11, -11, 18, -18, 27, -27, 38, -38, ...(W ? [52, -52] : [])]) opts.push([{ az: deg(d), zoom, el: deg(el) }, Math.abs(deg(d)) * 0.6 + Math.abs(1 - zoom) * 1.2 + el * 0.012]); // biraz yandan ve yukarıdan: arkadakinin yüzü öndekinin omzunun üstünden açılır
  if (cross >= 0.3) { if (one && shot.az == null) for (const s of [1, -1]) for (const d of [1, 0.75, 1.25]) opts.push([{ az: s * 1.2 * d }, 0.35 * d]); else if (!over) for (const d of [58, -58, 74, -74]) opts.push([{ az: deg(d) }, Math.abs(deg(d)) * 0.6]); }
  if (abed && who.length === 1) for (const el of [22, 32, 42]) for (const zoom of [1, 0.85]) for (const d of shot.az != null ? [0] : [0, 14, -14, 32, -32, 50, -50]) opts.push([{ az: deg(d), zoom, el: deg(el) }, Math.abs(deg(d)) * 0.6 + Math.abs(1 - zoom) * 1.2 + el * 0.008]);
  if (abed && shot.frame === 'all' && shot.az == null) for (const el of [0, 8]) for (const d of [58, -58, 72, -72, 86, -86]) for (const zoom of [1]) opts.push([{ az: deg(d), zoom, el: deg(el) }, Math.abs(deg(d)) * 0.6 + Math.abs(1 - zoom) * 1.2 + el * 0.008]); // alçak tavanlı odada yüz, ayakucunun üstünden değil yatağın yanından görünür
  // Omuz üstünde öndeki oyuncu kadrajda kalmalıdır; zaten sığmıyorduysa (iki kişi çok uzaktaysa) aranmaz, sığıyorken yitirmek pahalıdır.
  const mid = lerp(shot.t, shot.t1, 0.5), shoulder = (c) => { view(c, mid); cam.updateMatrixWorld(); const a = shot.on[0], L = locate(C.actors[a], mid); P.set(L.x, groundAt(C, L.x, L.z) + heights[a] * 0.8, L.z).project(cam); return Math.abs(P.x) < 1.1 && P.z < 1; };
  // Aday açı kamerayı alçak güneşe döndürüyorsa pahalıdır (bkz. glare); çekimin kendi açısı (yazarınki de) bundan etkilenmez.
  const az0 = shot.az != null ? deg(shot.az) : one ? shot.face ?? 0 : shot.track?.az ?? 0, sun0 = over ? 0 : glare(C, az0, shot.fov, aspect);
  const had = over && shoulder(null), ok = opts.map(([c, cost]) => [c, cost + (had && !shoulder(c) ? 1.2 : 0) + (c.az && C.sunAt ? Math.max(0, glare(C, az0 + c.az, shot.fov, aspect) - sun0) * 2 : 0)]);
  // Yalnız kalabalık ya da çizgi için aranıyorsa adaylar önce ucuz ölçülerle sıralanır; ışın yalnız en iyi birkaçına atılır.
  if (!rough) { const V = ok.map((o) => [packed(o[0]) * 0.9 + crossed(o[0]) * 0.7 + (chats.length || stars.length ? averted(o[0]) * 1.2 : 0) + astray(o[0]) * 12 + shrink(o[0]) + spoilt(o[0]) + veiled(o[0]) + o[1] * 0.5, o]); V.sort((p, q) => p[0] - q[0]); ok.splice(0, ok.length, ...V.slice(0, 10).map(([, o]) => o)); }
  list = ok.map(([c]) => c);
  const H = hidden(), turned = one && shot.az == null && !C.actors[who[0]].isProp ? list.map((c) => { let s = 0; for (const [t] of times) { const e = view(c, t), p = poseBase(C, who[0], t, null, null, true); const w = Math.abs(wrap(p.rotY + p.headYaw - Math.atan2(e.x - p.x, e.z - p.z))); s += Math.max(0, w - 0.95) + 4 * Math.max(0, w - 1.2); /* profilin ötesi yüz değildir: kenardaki komşudan kaçarken oraya dönülmez */ } return s / times.length; }) : null;
  let best = now, pick = null;
  list.forEach((c, j) => { const v = faces(H[j], 0) + trunks(c) + front(c) + veiled(c) + strays(c) * 0.9 + crumbs(c) * 0.9 + averted(c) * 1.2 + astray(c) * 12 + shrink(c) + spoilt(c) + (fixed ? 0 : packed(c) * 0.9 + crossed(c) * 0.7) + ok[j][1] * 0.5 + (turned ? turned[j] : 0); if (v < best - 1e-6) { best = v; pick = c; } });
  return titled(whole(centred(mixed(pick))));
}
/** Kadraj kenarının bir oyuncuyu ne kadar kestiği (bkz. staging.js → edgeCut). */
function cutBy(cam, L, ground, h, r, aspect) {
  const T = Math.tan(deg(cam.fov / 2)), top = _v.set(L.x, ground + h, L.z).project(cam), x = top.x, y1 = top.y, z = top.z, y0 = _v.set(L.x, ground, L.z).project(cam).y;
  return z > 1 || z < -1 ? 0 : edgeCut(x, y0, y1, r / (Math.hypot(cam.position.x - L.x, cam.position.y - ground - h / 2, cam.position.z - L.z) * T * aspect));
}
const poseYaw = (C, n, t) => poseOf(C, n, t).rotY;

const UP = new THREE.Vector3(0, 1, 0), IDENT = new THREE.Quaternion(), _m = new THREE.Matrix4(), ONE3 = new THREE.Vector3(1, 1, 1);
/** Ayak grubu: içindeki (x, z)'de duran oyuncuyu g yüksekliğine kaldırır ve ayağının çevresinde q kadar döndürür. */
function seat(group, x, g, z, q) {
  group.matrix.compose(_v.set(x, g, z), q, ONE3).multiply(_m.makeTranslation(-x, 0, -z));
  group.matrixWorldNeedsUpdate = true;
}
/** Temas gölgesi oyuncuyu izler; yerden yükseldikçe söner. */
function shade(group, p, up) {
  const b = group.userData.blob, k = p.visible === false ? 0 : 1 - smoothstep(0, 0.9, Math.max(0, up));
  b.position.x = p.x; b.position.z = p.z; b.visible = k > 0.01; b.material.opacity = 0.62 * k;
}
/** Kendi oyuncunun arayüzünü denetler ve eksik ölçüleri tamamlar. */
function customActor(name, a) {
  const need = (ok, what) => { if (!ok) throw new Error(`Screenplay: the actor of "${name}" must return ${what}; see "Your own character" in docs/screenplay.md`); };
  need(a && typeof a === 'object', '{ root, height, apply(pose) }');
  need(a.root?.isObject3D, 'a "root" that is a THREE.Object3D');
  need(typeof a.height === 'number' && a.height > 0, 'a "height" (a number, in scene units)');
  need(typeof a.apply === 'function', 'an "apply(pose)" method');
  return a;
}

/** Dünyada `props`: setlerdeki ağaç, kaya, çiçek… arazinin üstüne, eğimine yatarak oturur ve dünyanın ışığıyla sisini alır. */
function groundProps(W, crew, props, aspect, line) {
  if (!Array.isArray(props) || !props.length) return;
  const kit = createSet({ preset: 'studio', trees: ['#4f9a55', '#6fa04a', '#3f8a6c', '#93a24c'] }, { aspect });
  for (const p of props) {
    const [x, z] = p.at, g = kit.place(p.type, x, z, p.scale ?? 1);
    if (line) outline(g, { aspect }); else realistic(g);
    g.position.y = W.ground(x, z) - 0.03; g.quaternion.premultiply(W.quat(x, z).slerp(IDENT, p.type === 'tree' ? 0.8 : 0.2));
    crew.add(W.dress(g));
  }
}
/** Setin ön plana girip resmi kapatabilecek parçaları (ağaç, mantar, çalı): [{ x, z, r, y0, y1 }]. Çiçek, taş ve uzaktaki tepeler sayılmaz. */
function decorBlocks(scene) {
  const out = [], c = new THREE.Vector3(), s = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  for (const g of scene.children) if (g.isGroup && g.visible) for (const o of g.children) {
    const b = new THREE.Box3().setFromObject(o); if (b.isEmpty() || b.max.y < 0.9 || b.min.y > 4) continue;
    b.getCenter(c); b.getSize(s); if (Math.max(s.x, s.z) < 4.5 && Math.hypot(c.x, c.z) < 30) out.push({ x: c.x, z: c.z, r: Math.max(s.x, s.z) / 2, y0: Math.max(0, b.min.y), y1: b.max.y });
  }
  return out;
}
const _d = new THREE.Vector3();
/** Ekrandaki dikdörtgen (bkz. lint.js, plateOf); bakış yönü _d önceden kurulmuş olmalıdır. */
const plate = (cam, ...a) => plateOf(cam, _d, ...a);
/**
 * Setin önde duran parçaları resmin ne kadarını (frame, 0–1) ve kadrajdakilerin gövdesinin ne kadarını (body, 0–1) kapatıyor. Kamera kurulmuş ve matrisi
 * güncellenmiş olmalıdır. folk: [{ x, z, r, h }]. Saf; ışın atmaz, parçaların kutusuna bakar.
 */
function foreground(cam, blocks, folk, aspect) {
  cam.getWorldDirection(_d); const P = folk.map((p) => plate(cam, p.x, p.z, p.r * 0.7, 0, p.h, aspect)).filter(Boolean), near = Math.min(cam.userData.focus * 0.85, ...P.map((p) => p.far)); let frame = 0, body = 0;
  for (const o of blocks) {
    if (Math.hypot(o.x - cam.position.x, o.z - cam.position.z) < o.r * 0.95 && cam.position.y < o.y1 + 0.1) return { frame: 1, body: 1 }; // kamera ağacın içinde
    const q = plate(cam, o.x, o.z, o.r, o.y0, o.y1, aspect); if (!q) continue;
    const meet = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    if (q.far < near) frame += (meet(q, { x0: -1, y0: -1, x1: 1, y1: 1 }) / 4) * 0.8;
    for (const p of P) if (q.far < p.far) body += (meet(q, p) / Math.max(1e-6, (p.x1 - p.x0) * (p.y1 - p.y0))) * 0.8 / P.length;
  }
  return { frame: Math.min(1, frame), body: Math.min(1, body) };
}
/** Setin yerde duran parçaları (ağaç, kaya, koltuk…): [{ x, z, r, name }]. Alçak ve çok geniş parçalar (halı, tepe, deniz) engel sayılmaz. */
function decorCircles(scene) {
  const out = [], c = new THREE.Vector3(), s = new THREE.Vector3();
  scene.updateMatrixWorld(true);
  for (const g of scene.children) if (g.isGroup && g.visible) for (const o of g.children) {
    const b = new THREE.Box3().setFromObject(o);
    if (b.isEmpty() || b.min.y > 1.6 || b.max.y < 0.35) continue;
    b.getCenter(c); b.getSize(s);
    if (Math.max(s.x, s.z) < 4.5) out.push({ x: c.x, z: c.z, r: Math.max(s.x, s.z) * 0.42, name: o.name || 'the set' });
  }
  return out;
}

/** Gerçekçi bir dünyada (forest, lake, home, street) kadroda insan varsa hayvanlar ve eşyalar da gerçekçi çizilir; karar film boyuncadır. `style` yazan oyuncuya dokunulmaz. */
function realAnimals(spec) {
  const names = Object.keys(spec.cast ?? {}), preset = (s) => (typeof s === 'string' ? s : s?.preset);
  if (spec.look || !names.some((n) => spec.cast[n]?.kind === 'person') || ![spec.set, ...(spec.scenes ?? []).map((s) => s?.set)].some((s) => WORLD_NAMES.includes(preset(s)))) return spec;
  return { ...spec, cast: Object.fromEntries(names.map((n) => [n, (QUAD_KINDS.includes(spec.cast[n]?.kind) || PROP_KINDS.includes(spec.cast[n]?.kind)) && spec.cast[n].style == null ? { ...spec.cast[n], style: 'real' } : spec.cast[n]])) };
}
/** Balık ve kemik, onu yiyen hayvanın boyuna uyar (ayıya somon, kediye küçük balık): insan elinde tutmuyorsa. Film boyunca tek boy. */
function eaterSizes(spec) {
  const cast = spec.cast ?? {}, names = Object.keys(cast), persons = names.filter((n) => cast[n]?.kind === 'person'); if (!persons.length) return spec;
  const steps = [...(spec.script ?? []), ...(spec.scenes ?? []).flatMap((s) => s?.script ?? [])], uses = (who, what) => steps.some((st) => st && st[who] != null && JSON.stringify(st[who]).includes(`"${what}"`)), REF = { fish: 0.42, bone: 0.62 }; let out = null;
  for (const n of names) { const c = cast[n]; if (!c || !REF[c.kind] || c.scale != null || persons.some((p) => uses(p, n))) continue; const at = c.at ?? [0, 0], eaters = names.filter((m) => QUAD_KINDS.includes(cast[m]?.kind) && cast[m].scale == null && uses(m, 'eat')).sort((p, q) => Math.hypot((cast[p].at?.[0] ?? 0) - at[0], (cast[p].at?.[1] ?? 0) - at[1]) - Math.hypot((cast[q].at?.[0] ?? 0) - at[0], (cast[q].at?.[1] ?? 0) - at[1])); if (!eaters.length) continue; const k = clamp(naturalScale(cast[eaters[0]]) / REF[c.kind], 0.75, 2.4); if (Math.abs(k - 1) > 0.05) (out ??= { ...cast })[n] = { ...c, scale: +(naturalScale(c) * k).toFixed(3) }; }
  return out ? { ...spec, cast: out } : spec;
}
/** Oyuncunun ya da eşyanın yarı eni (kameraya dönük dururken): görünür ağların kutusundan. Kurulumda bir kez ölçülür. */
const _box = new THREE.Box3(), _bb = new THREE.Box3();
function halfWidth(ch, raw = false) { // raw: ağın gerçek yarı eni (x ve z), kıstırılmadan: eşyanın yakın çekimi buna göre kurulur
  if (ch.radius != null && !raw) return ch.radius;
  const root = ch.root, pos = root.position.clone();
  root.position.set(0, 0, 0); root.updateMatrixWorld(true);
  _box.makeEmpty();
  const walk = (o) => {
    if (!o.visible) return;
    if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); _box.union(_bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); }
    for (const c of o.children) walk(c);
  };
  walk(root);
  root.position.copy(pos); root.updateMatrixWorld(true);
  if (_box.isEmpty()) return 0.5;
  if (raw) return Math.max(-_box.min.x, _box.max.x, -_box.min.z, _box.max.z);
  return clamp(Math.max(-_box.min.x, _box.max.x), 0.2, Math.max(0.5, ch.height ?? 1));
}

/**
 * Senaryodan bir kompozisyon üretir.
 * spec: { id, size: [w, h], fps, cast, music, subtitles, lead, tail,
 *         set, script }                      ← tek sahne
 *   ya da { …, scenes: [{ set, script, via, cast }] }   ← birden çok mekân; kadro ortaktır.
 * Sahnedeki `cast`, oyuncuların o sahnedeki başlangıcını değiştirir ({ at, facing, mood, hidden });
 * `false` verilen oyuncu o sahnede yoktur.
 */
export function film(spec) {
  checkFields(spec, SCHEMA, 'screenplay', { js: true }); // yazım yanlışı olan alan sessizce atlanmaz
  spec = eaterSizes(realAnimals(spec));
  const [width, height] = spec.size ?? [1920, 1080], fps = spec.fps ?? 30;
  const defs = spec.scenes ?? [{ set: spec.set, script: spec.script }];
  if (spec.background != null && spec.background !== 'transparent') throw new Error(`Screenplay: "background" is ${JSON.stringify(spec.background)}; the only value is "transparent" (the film is rendered with a see-through background, as webm or mov). A place is a "set"`);
  const clear = spec.background === 'transparent';
  // Görsel dil: açıkça verilir ya da ilk setin adından anlaşılır ("set": "great-wave" tek başına yeter).
  const firstSet = defs[0].set ?? spec.set, firstName = typeof firstSet === 'string' ? firstSet : firstSet?.preset;
  const lookName = spec.look ?? (LOOKS[firstName] ? firstName : null);
  if (lookName && !LOOKS[lookName]) throw new Error(`Screenplay: unknown look "${lookName}" (known: ${LOOK_NAMES.join(', ')})`);
  const look = lookName ? LOOKS[lookName] : null;
  // spec.voices: false → sentetik ses; 'başka-film' → o filmin kayıtlarını kullan (ör. dikey sürüm).
  const V = voiceBank(spec.voices === false ? null : typeof spec.voices === 'string' ? spec.voices : spec.id, defs.map((sc) => sc.script), Object.keys(spec.cast), typeof spec.voices !== 'string' || spec.voices === spec.id);
  // "design": tek tohumdan palet, desenli duvar ve zemin, kadro renkleri ve kumaşları. Elle yazılan her alan tasarımı ezer.
  const people = Object.keys(spec.cast).filter((n) => !PROP_KINDS.includes(spec.cast[n].kind) && spec.cast[n].kind !== 'model' && spec.cast[n].kind !== 'cutout' && !spec.cast[n].actor && !QUAD_KINDS.includes(spec.cast[n].kind)); // hayvanlar kendi postunu giyer
  const designOf = (seed) => (seed != null && seed !== false ? design(seed, { cast: Math.max(1, people.length) }) : null);
  const D = designOf(defs[0].design ?? spec.design), D0 = D; // başlık, yazı tipi ve ton ilk sahnenin tasarımından gelir
  const dressed = (n, D) => { // kimlik (tohum) filmin tasarımından gelir, sahneden sahneye değişmez; renk ve kumaş sahnenindir
    const base = spec.cast[n], d = D?.cast[people.indexOf(n)];
    if (!d) return base;
    // seed: aynı türün başka bir bireyi (oranlar, yüz, kulak, aksesuar). "people": false ile kapatılır.
    return { color: d.color, accent: d.accent, ...(D0.people ? { seed: D0.cast[people.indexOf(n)].seed } : {}), ...(base.color || !d.pattern ? {} : { pattern: d.pattern }), ...base };
  };
  const dressSet = (set, D, explicit) => {
    const o = typeof set === 'string' ? { preset: set } : set;
    if (!D || (o.preset ?? 'meadow') !== 'studio') return set;
    // Set yazılmadıysa tasarım mekânı da seçer: döşenmiş bir oda ya da tohumdan üretilmiş bir dış mekân.
    if (D.place === 'world' && !explicit) return { preset: 'world', seed: D.seed };
    return { furnish: D.seed, palette: [D.backdrop, ...D.palette.colors], backdrop: D.backdrop, floor: D.floor, wall: D.wall, hemi: ['#ffffff', mix(D.backdrop, '#ffffff', 0.4), 1.6], rim: [mix(D.backdrop, '#ffffff', 0.6), 0.4], ...o };
  };
  // Tasarımın yazı karakteri: görsel dillerin yazı tiplerinden biri (ya da Inter).
  const titles = defs.flatMap((sc) => (Array.isArray(sc.script) ? sc.script : []).flatMap((st) => [st?.title, st?.card?.title ?? st?.card].flat()));
  const typo = spec.typeface != null ? typeface(spec.typeface) : D && !look ? seededFace(D.seed, titles) : null; // "typeface": ad ya da tohum
  // Altyazı görünümü ve pozlama: hatalar derlemede bildirilir. Altyazı yazı tipi bir ad ("bebas") ya da CSS yazısı ("700 60px Inter") olabilir.
  const SO = subtitleOptions(spec.subtitles, 'Screenplay: subtitles'), subType = SO?.font && !/\dpx/.test(SO.font) ? typeface(SO.font) : null;
  exposureOptions(spec.exposure);
  gradeOptions(spec.grade, 'natural', 'Screenplay: grade');
  if (spec.narrator != null) {
    if (typeof spec.narrator !== 'object' || Array.isArray(spec.narrator)) throw new Error('Screenplay: narrator must be an object: { pitch, rate, wave, gain, label }');
    for (const k of Object.keys(spec.narrator)) if (!NARRATOR_KEYS.includes(k)) throw new Error(`Screenplay: unknown narrator option "${k}" (known: ${NARRATOR_KEYS.join(', ')})`);
  }
  const parts = [], camera = cameraOf(spec), faults = [];
  let clock = 0;
  defs.forEach((sc, i) => {
    const cast = {}, Ds = designOf(sc.design ?? spec.design); // her sahne kendi tasarımını taşıyabilir
    for (const n of Object.keys(spec.cast)) {
      const o = sc.cast?.[n];
      cast[n] = o === false ? { ...dressed(n, Ds), hidden: true, heldBy: null } : { ...dressed(n, Ds), ...o };
    }
    let C; try { C = compileScript({ cast, set: sc.set ?? spec.set, voiceBank: V.bank, lineIds: V.ids, gaze: spec.gaze, narrator: spec.narrator, script: sc.script, camera: sc.camera ?? camera, aspect: width / height, last: i === defs.length - 1, sceneLabel: defs.length > 1 ? ` (scene ${i + 1})` : '', start: clock, lead: sc.lead ?? (i ? 0.25 : spec.lead), tail: i === defs.length - 1 ? spec.tail ?? 1.2 : sc.tail ?? 0.3 }); } catch (e) { if (!e.lines) { if (!faults.length) throw e; if (e.constructor !== Error) return; } faults.push(...(e.lines ?? [e.message])); return; } // öteki sahnelerin yanlışları da aynı anda söylenir
    C.set = dressSet(sc.set ?? spec.set ?? look?.set ?? (Ds || clear ? 'studio' : 'meadow'), Ds, !!(sc.set ?? spec.set ?? look?.set));
    if (clear) { /* saydam fon: yalnız stüdyo ışığı ve gölgeyi tutan zemin (sets.js) */
      const name = typeof C.set === 'string' ? C.set : C.set?.preset ?? 'studio';
      if (name !== 'studio') throw new Error(`Screenplay${defs.length > 1 ? ` (scene ${i + 1})` : ''}: "background": "transparent" leaves the set out, and this ${defs.length > 1 ? 'scene' : 'film'} has "set": "${name}". Remove the set (the cast is lit as in the studio and keeps its shadows), or remove "background"`);
      C.set = { ...(typeof C.set === 'string' ? {} : C.set), preset: 'studio', transparent: true };
    }
    Object.defineProperty(C, 'src', { value: sc, enumerable: false }); // sahnenin kendi tarifi (kalıcı belleğin anahtarı için)
    // Dünya: JavaScript'ten bir işlev (sahnenin ya da filmin `world`ü) ya da adıyla hazır bir dünya ("set": "forest").
    const wfn = sc.world ?? (sc.set == null ? spec.world : null);
    if (wfn != null && typeof wfn !== 'function') throw new Error('film: "world" must be a function (ctx) => world; in JSON use "set": { "preset": "forest" }');
    if (wfn) C.world = wfn; else if (WORLD_NAMES.includes(typeof C.set === 'string' ? C.set : C.set?.preset)) C.world = C.set?.door != null ? (({ door, ...o }) => o)(C.set) : C.set; // kapının başlangıç hâli dünyayı değiştirmez: aynı oda bir kez kurulur
    C.via = i ? sc.via ?? 'fade' : null; if (C.via === 'whip') C.sfx.push({ t: Math.max(0, C.start - WHIP / 2), type: 'whoosh', len: WHIP });
    parts.push(C);
    clock = C.end;
  });
  if (faults.length) throw faultError(faults);
  const duration = clock;
  // Son adımın başlığı filmin son karesine kadar durur: kapanışta logo adsız kalmaz.
  { const Z = parts.at(-1), T = Z.titles.at(-1); if (T && T.t >= Z.steps.at(-1).t - 1e-6) T.dur = Z.end - T.t + 1; }
  for (const C of parts) { for (const T of C.titles) T.text = wrapTitle(T.text, width / height); for (const K of C.cards) if (typeof K.title === 'string') K.title = wrapTitle(K.title, width / height, cardSize); } /* uzun başlık satırlara bölünür */
  // Müzik listesi: tarzlar ve dosyalar adımların `mark` adlarına bağlanır (bkz. soundcues.js).
  const allMarks = Object.assign({}, ...parts.map((C) => C.marks));
  const skills = skillOptions(spec.skills, { marks: allMarks, names: ['ground', 'sculpture', 'model', ...new Set(parts.flatMap((C) => C.names))] });
  if (skills?.acting) for (const C of parts) C.acting = { ...skills.acting, on: skills.acting.on ? [skills.acting.on].flat() : null };
  const plan = Array.isArray(spec.music) ? musicCues(spec.music, { marks: allMarks, duration, styles: MUSIC_STYLES }) : null;
  if (plan && defs.some((sc) => sc.music !== undefined)) throw new Error('Screenplay: use either a music list or a scene "music", not both');
  const cues = spec.sfx != null ? sfxCues(spec.sfx, { marks: allMarks, duration, known: STEP_SFX }) : [];
  for (const f of [...(plan?.files ?? []), ...cues, ...parts.flatMap((C) => C.sfx)]) if (f.file) f.url = soundFile(f.file, f.gain?.length ? ['films/music'] : ['films/sfx', 'films/music', 'films/assets']); // dosya yoksa derlerken söylenir
  const music = plan ? { bpm: plan.bpm, duck: plan.duck ?? undefined } : spec.music === false ? null : typeof spec.music === 'string' ? { style: spec.music } : spec.music ?? { style: 'playful' };
  const bpm = music?.bpm ?? 112;
  // Sahne başına müzik: "music": tarz adı (ya da false: o sahnede müzik susar). Yazılmayan sahne filmin tarzını çalar.
  // Tempo film boyunca aynıdır; tarz, sahne başına en yakın ölçü çizgisinde değişir.
  let sections = null;
  if (defs.some((sc) => sc.music !== undefined)) {
    if (music?.file) throw new Error('Screenplay: a scene "music" changes the style of the built-in score; it cannot be combined with music from a file');
    sections = defs.map((sc, i) => {
      const m = sc.music, style = m === undefined ? (music ? music.style ?? 'playful' : false) : m === false ? false : typeof m === 'string' ? m : m?.style;
      if (style !== false && !MUSIC_STYLES.includes(style)) throw new Error(`Screenplay (scene ${i + 1}): unknown music "${typeof m === 'object' ? JSON.stringify(m) : m}" (known: ${MUSIC_STYLES.join(', ')}, false)`);
      return { at: parts[i].start, style };
    });
  }
  if (music && !music.file && music.style != null && !MUSIC_STYLES.includes(music.style)) throw new Error(`Screenplay: unknown music "${music.style}" (known: ${MUSIC_STYLES.join(', ')}, false)`);
  const durationInFrames = Math.ceil(duration * fps);
  const marks = Object.assign({}, ...parts.map((C) => C.marks));

  return defineComposition({
    id: spec.id, width, height, fps, bpm, durationInFrames, ...(clear && { alpha: true }), cacheKey: digestSpec([spec, V.bank]), // kalıcı bellekte sesin anahtarı (işlev içeren tarifte null)
    ...(spec.exposure != null && { exposure: spec.exposure }),
    peak: spec.peak ?? 0.7, // -3 dB: konuşma ağırlıklı içerik için baş payı
    screenplay: { clashes: () => parts.flatMap(findClashes), scenes: parts, marks, duration, voices: V.report, narrator: spec.narrator ?? null, steps: parts.flatMap((C, i) => C.steps.map((st) => ({ ...st, scene: i + 1 }))) },

    async audio(ctx) {
      const band = createBand(ctx);
      band.buses.sfx.gain.value = spec.sfxLevel ?? 0.5;
      if (V.report.missing.length && typeof window !== 'undefined' && !window.__vithree) console.warn(`vithree: ${V.report.missing.length} line(s) have no recording: ${V.report.missing.map((l) => `${l.id} "${l.text}"`).join(', ')}`); // stüdyo; CLI kendisi bildirir
      if (plan) {
        const tracks = await Promise.all(plan.files.map((f) => loadAudio(ctx, f.url)));
        plan.files.forEach((f, k) => { // düğümler listenin sırasıyla kurulur, dosyaların yüklenme sırasıyla değil: toplama sırası (son bit) her render'da aynı kalır
          const src = ctx.createBufferSource(), g = ctx.createGain();
          src.buffer = tracks[k]; src.loop = true;
          f.gain.forEach(([at, v], i) => (i ? g.gain.linearRampToValueAtTime(v, at) : g.gain.setValueAtTime(v, at)));
          src.connect(g).connect(band.buses.musicLevel); src.start(f.t0, f.offset); src.stop(f.t1);
        });
        plan.score.forEach(([at, v], i) => (i ? band.buses.score.gain.linearRampToValueAtTime(v, at) : band.buses.score.gain.setValueAtTime(v, at)));
        if (plan.sections) autoScore(band, { style: plan.sections[0].style || MUSIC_STYLES[0], bpm, duration, level: plan.base, sections: plan.sections });
      } else if (music?.file) {
        // Dosyadan müzik: film boyunca çalar (kısaysa döner), sonda söner, replik sırasında kısılır.
        const url = byTail(MUSIC_FILES, `/films/music/${music.file}`);
        if (!url) throw new Error(`films/music/${music.file} not found`);
        const src = ctx.createBufferSource(), g = ctx.createGain(), level = music.level ?? 0.5;
        src.buffer = await loadAudio(ctx, url);
        src.loop = true;
        g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(level, 0.4);
        g.gain.setValueAtTime(level, Math.max(0.5, duration - 1.6)); g.gain.linearRampToValueAtTime(0, duration - 0.05);
        src.connect(g).connect(band.buses.musicLevel);
        src.start(0, music.offset ?? 0);
      } else if (music || sections) autoScore(band, { style: music?.style ?? 'playful', bpm, duration, level: music?.level ?? 0.55, sections });
      const said = [], buffers = new Map();
      const files = [...new Set(parts.flatMap((C) => [...C.names.flatMap((n) => C.actors[n].lines), ...C.narration].map((l) => l.file).filter(Boolean)).concat([...cues, ...parts.flatMap((C) => C.sfx)].map((s) => s.url).filter(Boolean)))];
      await Promise.all(files.map(async (u) => buffers.set(u, await loadAudio(ctx, u))));
      for (const C of parts) {
        for (const n of C.names) for (const l of C.actors[n].lines) { l.render(ctx, l.file ? band.buses.voice : band.buses.synth, buffers.get(l.file)); said.push([l.start, l.end, l.voice]); }
        for (const l of C.narration) { l.render(ctx, l.file ? band.buses.voice : band.buses.synth, buffers.get(l.file)); said.push([l.start, l.end, l.voice]); }
        said.push(...C.cries);
        for (const s of C.sfx) band.play(s.url ? buffers.get(s.url) : s.type === 'cry' ? s.name : s.type, s.t, s);
      }
      for (const s of cues) band.play(s.url ? buffers.get(s.url) : s.type, s.t, s);
      band.duckSfx(parts.flatMap((C) => [...C.names.flatMap((n) => C.actors[n].lines), ...C.narration].map((l) => [l.start, l.end])));
      band.duckMusic(said.sort((a, b) => a[0] - b[0]), music?.duck ?? 0.4);
      spec.audio?.(band, { scenes: parts, marks, duration });
    },

    async setup({ renderer, width: RW = width, height: RH = height }) { // RW, RH: çizilen boyut (`--scale` ile filmin kendi boyutundan büyük ya da küçük). Yerleşim filmin kendi boyutunda (width, height) kalır; yalnız çizim hedefleri ölçeklenir
      const took = (globalThis.__vithreeSetup = []), tick = (what) => took.push([what, performance.now()]); tick('start'); // kurulumun aşamaları: still --debug
      await loadFont('Inter', interBlack, { weight: '900' });
      await loadFont('Inter', interBold, { weight: '700' });
      await loadFont('Inter', interBlackExt, { weight: '900', unicodeRange: 'U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF' });
      await loadFont('Inter', interBoldExt, { weight: '700', unicodeRange: 'U+0100-02AF, U+0304, U+0308, U+0329, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF' });
      for (const [family, url, desc] of look?.fonts ?? []) await loadFont(family, url, desc);
      if (typo) await loadTypeface(typo);
      if (subType) await loadTypeface(subType);
      tick('fonts');
      const filmSig = buildCacheOpen() ? digestSpec({ ...spec, scenes: undefined, script: undefined }) : null; // filmin sahneler dışındaki tarifinin özeti (içinde işlev varsa null)
      const aspect = width / height;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      const stage = new Stage({ renderer, width: RW, height: RH, base: { width, height }, bloom: { strength: 0.16, radius: 0.5, threshold: 1.0 } });
      const grade = gradeOptions(spec.grade, look ? 'natural' : 'rich', 'Screenplay: grade'); /* tablo görünümleri kendi rengini taşır; ötekilerde varsayılan doygun ve kontrastlı */

      const craft = skills && createSkills(skills, { renderer, stage, width: RW, height: RH, realistic: parts.some((C) => C.world) }); // görüntü becerileri (docs/skills.md)
      // Dünyalar önce kurulur: aynı dünyada geçen sahneler onu paylaşır (kurulumu pahalıdır). Açıklık bütün o sahnelerin yerine göre açılır.
      for (const C of parts) planStage(C); // önceki kurulumun dekora göre çıkardığı yollar silinir: her kurulum aynı yerden başlar
      const films = []; // videolu kesme figürler: kare, çizimden önce hazırlanır
      const worlds = new Map(), worldKey = (w) => (typeof w === 'function' ? w : JSON.stringify(w)), feet = new Map();
      for (const C of parts) if (C.world) { const k = worldKey(C.world), z = footprint(C, aspect), e = worlds.get(k) ?? { spec: C.world, actors: [], cameras: [], free: [], doors: false, fridge: false }; e.doors ||= C.doorMoves.some((m) => !C.doors[m.door].kind) || C.doorInit.some((k) => k > 0); e.fridge ||= C.doorMoves.some((m) => C.doors[m.door].kind === 'fridge'); e.free.push(...z.free); (e.near ??= []).push(...z.near); e.actors.push(...z.actors); e.cameras.push(...z.cameras); worlds.set(k, e); }
      for (const e of worlds.values()) {
        const ctx = { renderer, width: RW, height: RH, aspect, stage: { actors: e.actors, cameras: e.cameras, free: e.free, near: e.near ?? [], doors: e.doors, fridge: e.fridge } };
        e.W = prepareWorld(typeof e.spec === 'function' ? await e.spec(ctx) : createWorld(e.spec, ctx), ctx);
        tick('world');
        Object.assign(e.W.zone, { actors: e.actors, cameras: e.cameras });
      }

      // Her sahnenin kendi dekoru ve kendi oyuncu kopyaları vardır: geçişte iki sahne aynı karede çizilebilir.
      for (const [index, C] of parts.entries()) {
        const W = C.world ? worlds.get(worldKey(C.world)).W : null, crew = W ? new THREE.Group() : null;
        const set = W ? { scene: W.scene, stage: crew, world: W.raw, sun: W.raw.sun ?? null, style: look ? setStyle(look.set ?? lookName) : null, heightAt: W.ground, update() {} } : createSet(C.set, { aspect });
        C.inWorld = !!W; // düz mekânda da (ev) eşya gerçek ele oturur
        if (W) { W.stage.add(crew); (W.crews ??= []).push(crew); C.ground = W.flat ? null : W.ground; }
        C.looseSeat = W?.raw.looseKind ?? null;
        C.decor = W ? null : decorBlocks(set.scene); // oyuncular sahneye girmeden: yalnız setin parçaları
        if (C.doorRefs.length || C.names.some((n) => C.actors[n].start0 || C.actors[n].moves.length || (W?.raw.seats && (C.actors[n].sits.length || C.actors[n].naps?.length)))) { // yürüyüş yolları, kurulan dekorun (dünyada gövdelerin ve suyun) çevresinden yeniden çıkarılır
          planStage(C, W ? { obstacles: W.trunks.map((T) => ({ x: T.x, z: T.z, r: T.r, name: T.name ?? 'a tree', seat: T.seat })), wet: W.wet, seats: W.raw.seats, doors: W.raw.doors } : { obstacles: decorCircles(set.scene) });
        }
        if (W && typeof C.set === 'object') groundProps(W, crew, C.set.props, aspect, !!W.raw.outline);
        const cold = C.set?.season === 'winter' || C.set?.weather === 'snow'; // karda paltolu insan, tersi yazılmadıkça eldivenlidir
        for (const [i, s] of C.seats.entries()) {
          if (W?.raw.placeSeat) { W.raw.placeSeat(s, crew); continue; } // odanın kendi mobilyası gibi
          const g = createSeat(s.kind, { h: s.h, w: s.w, seed: i + s.x * 3 + s.z, snow: cold && !!W }), yq = new THREE.Quaternion().setFromAxisAngle(UP, s.yaw + g.rotation.y); g.quaternion.copy(yq); { const b = s.kind === 'rock' ? 0.16 : 0.10, x = s.x - Math.sin(s.yaw) * b, z = s.z - Math.cos(s.yaw) * b; g.position.set(x, W ? W.ground(x, z) - 0.02 : 0, z); } g.name = `the ${s.kind}`;
          if (W) { g.quaternion.premultiply(W.quat(s.x, s.z).slerp(IDENT, 0.4)); crew.add(W.dress(g)); } else { set.scene.add(g); if (set.style) restyle(g, set.style, aspect); }
        }
        for (const w of C.warnings) console.warn(`vithree: ${w}`);
        let sun = set.sun ?? null; if (W && !sun?.isLight) { sun = null; W.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) sun ??= o; }); }
        const chars = {}, heights = {};
        C.portraits = {}; C.radii = {}; // kadraj: grubun gerçek yatay kaplamı
        for (const n of C.names) {
          const c = C.actors[n];
          chars[n] = c.isProp ? createProp({ ...c.spec, aspect, ...(c.spec.kind === 'shape' && { model: await loadShape(isShapeFile(c.spec.shape) ? { file: shapeFile(c.spec.shape.trim(), n), name: `films/assets/${c.spec.shape.trim()}` } : c.spec.shape).catch((e) => { throw new Error(`Screenplay: ${n}: ${e.message}`); }) }) }) : c.spec.actor ? customActor(n, await c.spec.actor({ renderer, width: RW, height: RH, aspect, name: n, spec: c.spec })) : c.spec.kind === 'model' ? await createModelActor(c.spec) : c.spec.kind === 'cutout' ? await createCutout(c.spec, { name: n, sun, contact: !W }) : createCharacter({ ...(QUAD_KINDS.includes(c.spec.kind) && beatOf(C, n)), ...(cold && c.spec.kind === 'person' && c.spec.coat && c.spec.gloves === undefined && { gloves: true }), ...c.spec, aspect });
          chars[n].setLight?.({ night: 0.05, evening: 0.45, dusk: 0.45, dawn: 0.7 }[C.set?.time ?? C.set?.preset] ?? 1); // gerçekçi hayvanın göz bebeği setin ışığına uyar: kedinin yarığı gündüz dar, gece yuvarlak (beast.js)
          if (chars[n].prepare) films.push(chars[n]);
          if (set.style && c.spec.kind !== 'cutout') restyle(chars[n].root, set.style, aspect); // oyuncular setin çizim diline bürünür
          else if (W && !W.raw.outline && !c.spec.actor && !isBeast(c.spec) && !['cutout', 'model'].includes(c.spec.kind)) realistic(chars[n].root, { fur: QUAD_KINDS.includes(c.spec.kind) || c.spec.kind === 'critter' }); // dünyada çizgi film konturu ve basamaklı gölge kalkar
          heights[n] = chars[n].height; C.radii[n] = halfWidth(chars[n]); if (c.isProp) (C.propR ??= {})[n] = halfWidth(chars[n], true); if (chars[n].portrait) C.portraits[n] = chars[n].portrait; if (chars[n].faceAt) (C.faceAt ??= {})[n] = (q) => chars[n].faceAt(q); if (isBeast(c.spec) && chars[n].lod?.fwd != null) (C.snouts ??= {})[n] = chars[n].lod; /* dört ayaklının başı gövdenin önündedir: yakın çekim başı bulur */
          chars[n].root.userData.actor = n; // vithree lint oyuncuyu sahnede bununla bulur (çizimi etkilemez)
          if (W) { // dünyada her oyuncu bir "ayak" grubunun içindedir: grup onu zemine oturtur ve eğime yatırır
            const f = new THREE.Group(); f.matrixAutoUpdate = false; f.add(W.dress(chars[n].root)); f.userData.blob = W.contact(C.radii[n]); f.add(f.userData.blob); crew.add(f); feet.set(chars[n], f);
          } else set.scene.add(chars[n].root);
        }
        /* Koyu oda (tasarımın fonu geceye yakınsa): oyuncular duvarla aynı karanlığa düşmez. Arkadan gelen açık bir kenar ışığı gövdeyi duvardan ayırır; oyuncunun koyu renkleri kendi
           tonunda biraz aydınlanır (açık renkleri hemen hiç). Oda karanlık kalır. Yalnız ana ışığı zayıf bir takım (neon) altında: odanın kendi ışığı ve güçlü tek ışık (drama) oyuncuyu zaten ayırır. */
        const murk = W || look || !C.set?.backdrop ? 0 : 1 - smoothstep(0.02, 0.06, luma(C.set.backdrop)), rig = SKILL_RIGS[skills?.lighting?.rig], dimmed = rig ? 1 - smoothstep(1.6, 2.6, Math.max(...rig.lights.map((l) => l[1]))) : 0;
        if (murk * dimmed > 0) {
          sceneRim(set.scene, mix(C.set.rim?.[0] ?? '#ffffff', '#ffffff', 0.5), 0.9 * murk * dimmed, new THREE.Vector3(-6, 4, -8));
          for (const n of C.names) chars[n].root.traverse((o) => { for (const m of [o.material].flat()) if (m?.isMeshToonMaterial && !m.userData.lifted && m.emissive.getHex() === 0) { m.userData.lifted = true; m.emissive.copy(m.color); m.emissiveMap = m.map; m.emissiveIntensity = 0.4 * murk * dimmed * (1 - smoothstep(0.1, 0.7, 0.2126 * m.color.r + 0.7152 * m.color.g + 0.0722 * m.color.b)); } });
        }
        // Dört ayaklının taşıdığı eşya ona sığacak boydadır ve bu boyu film boyunca korur: elde, ağızda ve yerde aynıdır (kadroda `scale` yazılıysa ona dokunulmaz).
        const fits = {};
        for (const n of C.names) if (C.actors[n].isProp) {
          const mode = CARRY_MODE[C.actors[n].spec.kind], own = C.actors[n].spec, sized = own.scale != null && !own.natural;
          fits[n] = sized || !mode ? 1 : Math.min(1, ...parts.flatMap((Q) => Q.actors[n].attach).filter((e) => e.to && (QUAD_KINDS.includes(C.actors[e.to].spec.kind) || (C.actors[e.to].spec.kind === 'model' && modelQuad(C.actors[e.to].spec)))).map((e) => (chars[e.to].anchor?.(mode, { kind: own.kind })?.size ?? Infinity) / chars[n].size));
          heights[n] *= fits[n]; C.radii[n] *= fits[n];
        }
        // Okşama: gerçekçi hayvanın baş tepesi modelden ölçülür (gövdesine göre: öne, sola, yukarı); el oraya iner (bkz. patPlace).
        for (const Q of parts.includes(C) ? parts : [C, ...parts]) for (const n of Q.names ?? []) for (const x of Q.actors[n].acts) if (x.type === 'pat' && !x.top && chars[x.with]?.lod?.at) { try { const ch = chars[x.with], ps = poseOf(Q, x.with, x.tc), P3 = ch.lod.crown ? ch.lod.crown(ps).top /* kafatasının tepesi, iki kulağın arası (kulak uçları değil) */ : ch.lod.at(ps)[2]; if (ch.lod.crown) { const P = (x.path = { t0: x.t0, dt: 1 / 30, n: Math.ceil((x.t1 - x.t0) * 30) + 2, top: [], nape: [] }); for (let i = 0; i < P.n; i++) { const c = ch.lod.crown(poseOf(Q, x.with, P.t0 + i * P.dt)); P.top.push(c.top); P.nape.push(c.nape); } ch.apply(ps); } /* el, başın o andaki yüzeyini izler (hayvan ele yaslanırken de): tepe ve ense okşama boyunca kare kare ölçülür; pozun saf işlevidir */ const dx = P3[0] - ps.x, dz = P3[2] - ps.z, c = Math.cos(ps.rotY), k = Math.sin(ps.rotY); x.top = { f: dx * k + dz * c, s: dx * c - dz * k, u: P3[1] }; } catch { /* ölçülemezse biçimden hesaplanır */ } }
        // Okşayan ya da okşanan çizgi karakterin kolu: omzun, kalça ekseninin yeri ve kol boyu durur hâlde modelden ölçülür (tohumdan gelen yapı her karakterde başkadır; bkz. toonArm).
        for (const Q of parts.includes(C) ? parts : [C, ...parts]) for (const n of Q.names ?? []) { const A = Q.actors[n], ch = chars[n], j = ch?.root?.userData.joints?.find((q) => q[0] === 'right hand'); if (A.armGeo || !j || !Array.isArray(j[2]) || !isToon(A) || !(A.acts.some((x) => x.type === 'pat' || x.type === 'pick' || x.type === 'put') || A.pats?.length)) continue; try { const ps = poseOf(Q, n, Q.start ?? 0); ch.apply({ ...ps, y: 0, sit: 0, lie: 0, crouch: 0, lean: 0, weight: 0 /* omuz, ağırlığın o an bastığı bacağa göre ölçülmez */, tilt: 0, squash: 1, swingL: 0, swingR: 0, armL: 0.12, armR: 0.12, act: null, walk: { ...ps.walk, amount: 0, lean: 0 } }); ch.root.updateMatrixWorld(true); const sc = ch.root.getWorldScale(new THREE.Vector3()).x, loc = (o) => ch.root.worldToLocal(o.getWorldPosition(new THREE.Vector3())).multiplyScalar(sc), own = ch.root.userData.arm, sh = loc(own?.shoulder ?? j[1]), hp = loc(own?.hip ?? j[1].parent.parent); A.armGeo = { sx: -sh.x, sy: sh.y, sz: sh.z, hy: hp.y, L: (own?.L ?? Math.hypot(...j[2])) * sc, r: (own?.r ?? 0.135) * sc }; { const hd = ch.root.userData.head; if (hd) { ch.apply({ ...ps, y: 0, rotY: 0, sit: 0, lie: 0, crouch: 0, lean: 0, tilt: 0, squash: 1, headYaw: 0, headPitch: 0, headTilt: 0, act: null, walk: { ...ps.walk, amount: 0, lean: 0 } }); ch.root.updateMatrixWorld(true); const sz = new THREE.Box3().setFromObject(hd).getSize(new THREE.Vector3()); if (sz.x > 0.2 * sc && sz.x < 2.4 * sc) A.headR = Math.max(sz.x, sz.z) / 2; } } /* başın yarı eni modelden: robotun kutusu, damlanın gövdesi, çocuğun saçı başka başkadır (bkz. toonHead) */ ch.apply(ps); } catch { /* ölçülemezse türün ölçüleri kullanılır */ } }
        // Oturan, yatan, çömelen okşanan (insan, çizgi karakter): başının o andaki yeri ayakta duruşundakiyle karşılaştırılır; el o kadar aşağı (öne, yana) iner.
        for (const Q of parts.includes(C) ? parts : [C, ...parts]) for (const n of Q.names ?? []) for (const x of Q.actors[n].acts) if (x.type === 'pat' && !x.top && !chars[x.with]?.lod?.at && chars[x.with]?.root?.userData.head) { try { const ch = chars[x.with], hd = ch.root.userData.head, ps = poseOf(Q, x.with, x.tc), at = (q) => { ch.apply(q); ch.root.updateMatrixWorld(true); return hd.getWorldPosition(new THREE.Vector3()); }, P1 = at(ps), P0 = at({ ...ps, y: 0, sit: 0, lie: 0, crouch: 0, kneel: 0, stoop: 0, lean: 0, headPitch: 0, headYaw: 0, headTilt: 0, squash: 1, act: null }), c = Math.cos(ps.rotY), k = Math.sin(ps.rotY), dx = P1.x - P0.x, dz = P1.z - P0.z, drop = P0.y - P1.y; ch.apply(ps); if (drop > 0.03 || Math.hypot(dx, dz) > 0.05) x.top = { drop, df: dx * k + dz * c, ds: dx * c - dz * k }; } catch { /* ölçülemezse ayakta boyu kullanılır */ } }
        for (const Q of parts.includes(C) ? parts : [C, ...parts]) for (const n of Q.names ?? []) { const sn = chars[n]?.lod; if (!sn?.at) continue; for (const x of Q.actors[n].acts) if (x.type === 'eat' && x.at && x.adj == null) { try { { const o = chars[x.what]?.root; if (o && Q.actors[x.what]?.spec.kind === 'bone') { const ry = o.rotation.y; o.rotation.y = 0; o.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(o); o.rotation.y = ry; o.updateMatrixWorld(true); x.pin = { half: (bx.max.x - bx.min.x) / 2, top: bx.max.y - bx.min.y, rot: ry }; } } const b = bodyAt(Q.actors[n], x.t0), dx = x.at[0] - b.x, dz = x.at[1] - b.z, d = Math.hypot(dx, dz) || 1, round = ['apple', 'cake', 'cup', 'bowl'].includes(Q.actors[x.what]?.spec.kind), big = x.r > 0.25 * sn.head || round /* yuvarlak yiyecekte burun içine girmez */, tm = x.tw ? x.tc + 0.02 : Math.max(x.tc + 0.02, lerp(x.tc, x.t1 - eatBack(x.t1 - x.t0, x.tc - x.t0), 0.6)); /* gövde yiyeceğe dönmeyi bitirdikten sonra ölçülür (yandan gelip duran hayvan baş indiğinde hâlâ döner): yoksa uzanış yanlış yöne ölçülür, burun yiyeceğin yanına iner */ let adj = 0; x.adj = 0; for (let it = 0; it < 3; it++) { const P3 = sn.at(poseOf(Q, n, tm)), q = big ? P3[1] : [lerp(P3[1][0], P3[0][0], 0.3), 0, lerp(P3[1][2], P3[0][2], 0.3)]; adj = clamp(adj + ((x.at[0] - q[0]) * dx + (x.at[1] - q[2]) * dz) / d - (x.r > 0.25 * sn.head ? x.r * 0.9 : round ? x.r * 0.55 : 0) + (x.pin && x.tw ? x.pin.half * 0.28 : 0) /* yatarak kemiren yarım kemik boyu daha sokulur: pati kemiğin ucuna değil gövdesine basar */, -1.5, 0.6); x.adj = adj; } /* büyük yiyecekte (fareye elma) burun yüzeyde durur; küçük ve yassı yiyecek (kemik, balık) çenenin altına gelir: ağız üstüne kapanır. Ölçüm, bulunan düzeltmeyle yinelenir: yiyeceğin üstünde duran hayvan (inek, ayı) geri çekilirken sınırlara dayanınca ilk ölçüm kalanı göstermez */ } catch { x.adj = 0; } } } // gerçekçi hayvan yerden yerken burnu yiyeceğin yüzeyine gelir: eğilen başın uzanışı türe göre değişir, burada bir kez ölçülür
        tick('cast');
        const extra = await spec.setup?.({ scene: set.scene, set, chars, renderer, screenplay: C, index });
        C.restAt = W?.rest ? (x, z) => W.rest(x, z) - W.ground(x, z) : null; C.grips = Object.fromEntries(C.names.filter((n) => C.actors[n].isProp).map((n) => [n, chars[n].grip * fits[n]])); // uzanan elin hedefi: eşyanın durduğu yükseklik
        C.aspect = aspect; C.heights = heights; // bakışın baş eğimi için boylar
        // cam: bu çekimin o karedeki kamerası — kameraya konuşan oyuncu onu izler (geçişte her çekim kendi kamerasıyla çizilir).
        // Dört ayaklının taşıdığı eşya: hayvanın o karedeki gerçek ağız ya da sırt noktasına oturur. Bunun için önce taşıyanlar, sonra taşınan eşyalar uygulanır.
        const hand = (n, ref) => {
          const A = chars[ref.by].anchor?.(ref.mode, { kind: C.actors[n].spec.kind, size: chars[n].size * fits[n] });
          if (!A) return null;
          if (W) { W.toLocal(_v.set(A.x, A.y, A.z)); A.x = _v.x; A.y = _v.y; A.z = _v.z; }
          const pr = chars[n], fit = fits[n], g = ref.mode === 'back' ? 0 : pr.grip * fit, tip = A.tip ?? 0, f = (ref.mode === 'back' || A.exact ? 0 : pr.size * fit * 0.16) + Math.sin(tip) * g;
          return { x: A.x + Math.sin(A.rotY) * f, y: A.y - Math.cos(tip) * g, z: A.z + Math.cos(A.rotY) * f, rotY: A.rotY + (ref.off ?? 0), tip: A.tip ?? 0, yaw: A.rotY };
        };
        // Eşya, taşıyanının yönüne ve eğimine yumuşak döner; yere inerken son yönünde kalır.
        const turnIn = (p, c, b, a) => { if (b) p.rotY = a ? a.rotY + wrap(b.rotY - a.rotY) * c.kr : b.rotY; else if (a) p.rotY = a.rotY; if (a?.tip || b?.tip) { const A = (a?.tip ?? 0) * (1 - c.k), B = (b?.tip ?? 0) * c.k, ya = a?.yaw ?? b.yaw, yb = b?.yaw ?? a.yaw, x = Math.sin(ya) * A + Math.sin(yb) * B, z = Math.cos(ya) * A + Math.cos(yb) * B; /* eğim iki elin yatık yönleri arasında geçer: yönü bir karede yeni sahibinkine dönünce çiçeğin başı sıçrıyordu */ p.tip = { a: Math.hypot(x, z) * Math.sign(A + B || 1), yaw: A + B < 0 ? Math.atan2(-x, -z) : Math.atan2(x, z) }; } };
        const flats = C.names.filter((n) => C.actors[n].spec.kind === 'cutout'), aimFlat = (n, p, t, cam) => { if (cam && flats.includes(n)) { p.eye = cam; if (cam.shot) p.flip = flipAt(C, n, t, cam.shot); } };
        // Dört ayaklının basışları (footwork.js): patilerin sahne boyunca izi ilk çizilen karede bir kez okunur. Kameraya bakan hayvan için o anın çekiminin kamerası kullanılır; sonuç yalnız filme bağlıdır.
        const footPlans = new Map(), footCam = new THREE.PerspectiveCamera(50, aspect);
        const footPlan = (n) => {
          const a = C.actors[n], ch = chars[n], two = !!ch.solesAt, N = Math.max(2, Math.ceil(C.end * FOOT_FPS) + 2), P = new Float32Array(N * (two ? 8 : 12)), free = new Uint8Array(N), pivot = two && a.acts.some((x) => x.type === 'spin') ? new Float32Array(N) : null, eyes = [...a.faces.map((f) => f.value), ...(a.gaze ?? []).map((g) => g.to)].includes('camera'); let k = 0;
          for (let i = 0; i < N; i++) {
            const t = i / FOOT_FPS; while (k < C.shots.length - 1 && t >= C.shots[k + 1].t - 1e-6) k++; if (eyes) aimCamera(footCam, takes[k], C, heights, t, aspect);
            const p = poseOf(C, n, t, bpm, eyes ? footCam.userData.eye : null, true); if (two) { free[i] = ch.solesAt(p, P, i * 8) ? 1 : 0; if (pivot) pivot[i] = (p.pivot ?? 0) * (p.pivotOn ?? 1); continue; } ch.apply(p); free[i] = ch.pawFree || p.visible === false ? 1 : 0; for (let j = 0; j < 4; j++) P.set(ch.paws[j], (i * 4 + j) * 3);
          }
          if (two) return planSteps({ n: N, P, free, pivot, ball: ch.ball ?? 0 }, ch.height, ...(ch.stepper ?? [1, 0]));
          return planFeet({ n: N, P, free }, ch.height, a.shape && isBeast(a.spec) ? turnSlow(a) : 1);
        };
        const plantFeet = (n, p, t) => { if (!(chars[n].paws || chars[n].solesAt) || C.drafting || takes.length < C.shots.length) return; let F = footPlans.get(n); if (!F) footPlans.set(n, (F = footPlan(n))); if (chars[n].solesAt) { p.steps = stepsAt(F, t * FOOT_FPS); return; } (p.walk ??= {}).feet4 = footsAt(F, t * FOOT_FPS); };
        const applyWorld = (t, cam) => {
          const frames = {}, late = [];
          for (const n of C.names) {
            const p = poseOf(C, n, t, bpm, cam); aimFlat(n, p, t, cam); if (C.drafting || cam?.shot?.far?.has(n)) p.far = true; p.bake = C.drafting && 'rough'; if (p.hold?.n) p.hold.size = chars[p.hold.n].size * fits[p.hold.n];
            if (C.actors[n].isProp) { late.push([n, p]); continue; }
            // Zemine oturt; iki ayaklı eğime kısmen, dört ayaklı tam yatar.
            const quad = QUAD_KINDS.includes(C.actors[n].spec.kind) || chars[n].quad, F = (frames[n] = { x: p.x, z: p.z, g: W.ground(p.x, p.z), q: new THREE.Quaternion().setFromUnitVectors(UP, W.normal(p.x, p.z, _v)) });
            if (!quad) F.q.slerp(IDENT, 0.4);
            seat(feet.get(chars[n]), p.x, F.g, p.z, F.q);
            shade(feet.get(chars[n]), p, p.y); plantFeet(n, p, t);
            chars[n].apply(p);
          }
          W.stage.updateMatrixWorld(true);
          // Eşyalar: elde, taşıyanın zeminine ve eğimine göre; yerde, kendi altındaki zemine göre.
          const spot = (holder, v) => { const F = holder && frames[holder]; if (!F) return { x: v.x, y: v.y + W.ground(v.x, v.z), z: v.z }; _v.set(v.x - F.x, v.y, v.z - F.z).applyQuaternion(F.q); return { x: _v.x + F.x, y: _v.y + F.g, z: _v.z + F.z }; };
          for (const [n, p] of late) {
            p.scale = fits[n];
            const g = p.rig, c = p.carry, q = new THREE.Quaternion();
            let P1 = spot(null, p); if (W.rest && !g && !C.actors[n].moves.length) P1.y = p.y + W.rest(p.x, p.z);
            if (g) {
              const b = c?.to && hand(n, c.to), from = c?.from && hand(n, c.from), P0 = from || spot(g.from, g.at);
              P1 = b || spot(g.to, g.end); if (W.rest && !b && !g.to) P1.y = g.end.y + W.rest(g.end.x, g.end.z); if (W.rest && !c?.from && !g.from) P0.y = g.at.y + W.rest(g.at.x, g.at.z);
              p.x = lerp(P0.x, P1.x, g.k); p.z = lerp(P0.z, P1.z, g.k); p.y = lerp(P0.y, P1.y, g.ky) + g.lift;
              if (g.put) { const Q = spot(null, { x: g.put.x, y: 0, z: g.put.z }); if (W.rest) Q.y = W.rest(g.put.x, g.put.z); p.x = lerp(p.x, Q.x, g.put.k); p.y = lerp(p.y, Q.y, g.put.k); p.z = lerp(p.z, Q.z, g.put.k); } // çizgi karakter koyarken: eşya elden konacağı yere iner
              turnIn(p, c, b, from);
              q.copy(frames[g.from]?.q ?? W.quat(g.at.x, g.at.z)).slerp(frames[g.to]?.q ?? W.quat(g.end.x, g.end.z), g.k);
            } else { p.y = P1.y; q.copy(W.quat(p.x, p.z)); }
            seat(feet.get(chars[n]), p.x, p.y, p.z, q); shade(feet.get(chars[n]), p, p.y - W.ground(p.x, p.z)); p.y = 0;
            chars[n].apply(p);
          }
          extra?.update?.(t);
        };
        const apply = (t, cam) => {
          if (W) { applyWorld(t, cam); return; }
          set.update(t);
          const late = [];
          for (const n of C.names) { const p = poseOf(C, n, t, bpm, cam); aimFlat(n, p, t, cam); if (C.drafting || cam?.shot?.far?.has(n)) p.far = true; p.bake = C.drafting && 'rough'; if (p.hold?.n) p.hold.size = chars[p.hold.n].size * fits[p.hold.n]; if (C.actors[n].isProp) p.scale = fits[n]; if (p.carry) late.push([n, p]); else { plantFeet(n, p, t); chars[n].apply(p); } }
          for (const [n, p] of late) {
            const c = p.carry, a = c.from && hand(n, c.from), b = c.to && hand(n, c.to);
            if (a || b) {
              const P0 = a ?? c.at, P1 = b ?? c.end;
              p.x = lerp(P0.x, P1.x, c.k); p.y = lerp(P0.y, P1.y, c.ky) + c.lift; p.z = lerp(P0.z, P1.z, c.k);
              turnIn(p, c, b, a);
            }
            chars[n].apply(p);
          }
          extra?.update?.(t);
        };
        // Hareket ölçümü (motionprobe.js): k. çekimin t anındaki kamerası ve pozları, çizmeden. Kamera yereldir (dünyada da).
        const takes = [], eyeCam = new THREE.PerspectiveCamera(50, aspect);
        Object.defineProperty(C, 'probe', { configurable: true, enumerable: false, value: { chars, W, /* başlığın ardına düşen yazılı levha (menü, kara tahta): başlık kutusunun örtülen payı (0–1) */ written(T) { let m = 0; for (const u of [0.15, 0.5, 0.85]) { const t = T.t + T.dur * u, k = C.shots.findLastIndex((s) => s.t <= t + 1e-6); if (k < 0 || !takes[k] || !W?.raw.written?.length) continue; aimCamera(eyeCam, takes[k], C, heights, t, aspect); eyeCam.updateMatrixWorld(); const B = titleBand(T, aspect, true); for (const Q of W.raw.written) { const P = Q.map((q) => _v.set(...q).project(eyeCam).clone()); if (P.some((q) => q.z > 1)) continue; const X = P.map((q) => q.x), Y = P.map((q) => q.y); m = Math.max(m, (Math.max(0, Math.min(B[2], Math.max(...X)) - Math.max(B[0], Math.min(...X))) * Math.max(0, Math.min(B[3], Math.max(...Y)) - Math.max(B[1], Math.min(...Y)))) / ((B[2] - B[0]) * (B[3] - B[1]))); } } return m; }, cover(cam, t) { return pressOf(cam, C.names.filter((n) => !C.actors[n].isProp && visibleAt(C.actors[n], t)).map((n) => [n, figureAt(C, n, t, heights)]), [], aspect).cover; }, at(k, t) { aimCamera(eyeCam, takes[k], C, heights, t, aspect); eyeCam.updateMatrixWorld(); apply(t, eyeCam.userData.eye); (crew ?? set.scene).updateMatrixWorld(true); return eyeCam; } } });
        C.keep = (W?.raw.doors ?? []).filter((d) => d.live && !d.kind);
        { const B = W?.raw.size; C.box = B?.hx && W.raw.indoor ? { x0: -B.hx + 0.35, x1: B.hx - 0.35, z0: B.zb + 0.35, z1: B.zf - 0.25, ...(B.H && { top: B.H - 0.2 }) } : null; } C.sunAt = W?.sunAt?.() ?? null; recut(C, heights, aspect);
        const sceneSig = filmSig && !C.names.some((n) => ['cutout', 'model', 'shape'].includes(C.actors[n].spec.kind) || C.actors[n].spec.actor) && digestSpec(C.src) ? `${filmSig}:${digestSpec(C.src)}:${index}:${aspect.toFixed(5)}:${digest(JSON.stringify([C.duration, C.shots.map((s) => [s.t, s.t1]), C.steps.map((s) => [s.t, s.t1])]))}` : null;
        C.sig = sceneSig;
        let skill = null;
        if (craft) { const targets = {}; for (const n of C.names) { targets[n] = chars[n].root; if (C.actors[n].isProp) chars[n].root.userData.skillProp = true; } skill = await craft.attach({ scene: set.scene, group: crew ?? set.scene, sun, heightAt: W ? W.ground : undefined, targets }); }
        C.shots.forEach((s, k) => {
          const shot = (takes[k] = shotOf(C, s));
          s.frame = { type: shot.type ?? 'full', on: shot.on }; // vithree lint: çekimin türü ve kadrajdakiler
          C.drafting = true; // kamera aranırken insanlar seyrek çizilir: ışın sınamaları ve giydirme ucuzlar
          // Kadraj çözümü pahalıdır ve filmin saf işlevidir: kalıcı bellek açıksa (CLI) aynı film için diskten gelir. JSON'dan geçer ki
          // bellekli ve belleksiz sonuç aynı olsun. Dosyadan gelen figürlerde (kesme, model) ve kod verilen filmlerde saklanmaz.
          const solve = () => composeShot(shot, C, { prev: k && !s.via && !C.cards.some((K) => (K.t0 ?? K.t) < shot.t + 0.1 && K.t + K.dur > shot.t - 0.3) ? takes[k - 1] : null, next: C.shots[k + 1] && !C.shots[k + 1].via && !C.cards.some((K) => (K.t0 ?? K.t) < C.shots[k + 1].t + 0.1 && K.t + K.dur > C.shots[k + 1].t - 0.3) ? shotOf(C, C.shots[k + 1]) : null, W, heights, aspect, chars, scene: set.scene, crew, apply });
          shot.fix = sceneSig ? JSON.parse(new TextDecoder().decode(cachedArrays(`shot:${sceneSig}:${k}`, () => [new TextEncoder().encode(JSON.stringify(solve() ?? null))])[0])) : solve();
          linkShots(takes[k - 1], shot, s, C, heights, aspect);
          s.frame.glide = !!shot.glide; if (s.left) s.frame.left = s.left.filter((n) => visibleAt(C.actors[n], lerp(shot.t, shot.t1, 0.5)));
          if (C.decor?.length && (shot.frame === 'all' || shot.frame === 'group')) s.frame.front = [0.15, 0.5, 0.85].reduce((v, u) => { const t = lerp(shot.t, shot.t1, u); aimCamera(_far, shot, C, heights, t, aspect); _far.aspect = aspect; _far.updateProjectionMatrix(); _far.updateMatrixWorld(); return Math.min(v, foreground(_far, C.decor, standingOf(C, shot.on, heights, t), aspect).frame); }, 1); // önde duran ağacın çekim boyunca kapattığı pay (denetim)
          C.drafting = false; shot.far = new Set(C.names.filter((n) => C.portraits[n] && [0, 0.5, 1].every((u) => { const t = lerp(shot.t, shot.t1, u), e = (aimCamera(_far, shot, C, heights, t, aspect), _far.userData.eye), q = spot(C, n, t); return (C.portraits[n].head * 540) / (Math.hypot(e.x - q.x, e.z - q.z, e.y - heights[n] * 0.6) * Math.tan(THREE.MathUtils.degToRad(shot.fov) / 2)) < 64; }))); // başı 1080p'de 64 pikselden küçük kalan insan bu çekimde seyrek saçla çizilir
          if (shot.glide) { const both = new Set([...shot.far].filter((n) => shot.glide.from.far.has(n))); for (let q = shot; q; q = q.glide?.from) q.far = both; } // süzülürken kimsenin çizimi değişmez
          if (!W && set.moonFor) shot.moon = shot.glide ? shot.glide.from.moon : set.moonFor([0.02, 0.5, 0.98].map((u) => { const c = new THREE.PerspectiveCamera(shot.fov, aspect, 0.1, 1000); aimCamera(c, shot, C, heights, lerp(shot.t, shot.t1, u), aspect); c.updateMatrixWorld(); return c; }), C.titles.filter((T) => T.t < shot.t1 && T.t + T.dur > shot.t).map((T) => titleBand(T, aspect, true))); // ay kadrajda kesilmez, başlığa değmez (sets.js)
          const camera = new THREE.PerspectiveCamera(shot.fov, aspect, W ? W.near : 0.1, W ? W.far : 1000);
          if (W) {
            // Kare hazırlığı: kamera (yerel → dünya), oyuncular, dünyanın kendi güncellemesi. Dünyanın durumu kameraya bağlıdır; geçişte iki
            // çekim aynı dünyayı çizerken her çizimden önce o çekimin hâline dönülür (aşağıda scene.onBeforeRender).
            camera.userData.prepare = (t) => {
              camera.userData.t = t; W.live = camera; W.busy = true;
              for (const g of W.crews) g.visible = g === crew;
              aimCamera(camera, shot, C, heights, t, aspect);
              W.toWorld(camera.position); camera.updateMatrixWorld();
              apply(t, camera.userData.eye);
              W.setExposure(shot.exposure ?? W.exposure ?? 1, shot.light);
              const on = shot.on.filter((n) => C.actors[n]).map((n) => locate(C.actors[n], t)), at = { x: 0, z: 0, naps: napsAt(C, t), doors: doorsAt(C, t), brollies: C.names.filter((n) => C.actors[n].spec.kind === 'umbrella' && chars[n].root.visible !== false).map((n) => { const o = chars[n].root; o.updateWorldMatrix(true, false); const m = o.matrixWorld.elements, s = Math.hypot(m[4], m[5], m[6]); return s > 0.01 && m[5] / s > 0.8 ? [m[12] + m[4] * 0.85, m[13] + m[5] * 0.85, m[14] + m[6] * 0.85, 0.78 * s] : null; }).filter(Boolean) /* dik tutulan şemsiyelerin kenarı: yağmurda çıta uçlarından su damlar (street.js → view.brollies) */, lap: (() => { for (const n of C.names) for (const x of C.actors[n].acts) if (x.type === 'eat' && x.drink && !x.food && x.at && t > x.tc && t < x.t1) return [x.at[0], x.at[1], ((t - x.tc + 0.02) * CHEW) % 1, smoothstep(x.tc, x.tc + 0.3, t) * (1 - smoothstep(x.t1 - 0.75, x.t1 - 0.1, t))]; return null; })() /* gölden içen: su yüzeyinde halkalar (lake.js → uLap) */ };
              for (const p of on) { at.x += p.x / on.length; at.z += p.z / on.length; }
              W.update(t, camera, at);
              W.busy = false;
            };
            (W.shots ??= []).push([shot, camera, C]);
          }
          const via = k === 0 ? C.via : s.via;
          stage.add({ scene: set.scene, camera, update: (ctx) => { const t = ctx.globalFrame / fps; if (W) camera.userData.prepare(t); else { aimCamera(camera, shot, C, heights, t, aspect); apply(t, camera.userData.eye); if (shot.moon) set.putMoon(...shot.moon); set.frame?.(camera, shot.type ?? 'full'); /* ön plan çerçevesi (sets.js) */ }
            // "dof": yakın ve omuz üstü çekimlerde odak oyuncuda kalır, arka plan yumuşar; geniş çekimler net kalır.
            const R = camera.userData.rack, k = spec.dof === true || (R && spec.dof == null) ? 1 : +spec.dof || 0, unit = W ? W.unit : 1, fd = camera.userData.focus * unit;
            stage.fx.dof = R ? (k ? { focus: R.focus * unit, range: R.range * unit, sharp: R.sharp * unit, max: 9 * k * R.amount } : null) : k && camera.userData.tight ? { focus: fd, range: fd * 1.5, max: 9 * k } : null; skill?.update(t, camera); }, ...(skill?.screen && { screen: skill.screen }) },
            { from: Math.round(s.t * fps), duration: Math.round((s.t1 - s.t) * fps), transition: via ? { type: via, frames: Math.round(fps * (via === 'whip' ? WHIP : 0.7)), ...(via === 'whip' && { dir: k ? whipSide(takes[k - 1], shot, C, heights, aspect) : 1 }) } : null });
        });
      }

      for (const { W } of worlds.values()) {
        const before = W.scene.onBeforeRender;
        W.scene.onBeforeRender = (r, sc, cam, ...rest) => {
          if (!W.busy && cam.userData.prepare && W.live !== cam) { cam.userData.prepare(cam.userData.t); sc.updateMatrixWorld(); }
          W.trample(); before?.call(sc, r, sc, cam, ...rest);
        };
        if (W.exposure != null) continue;
        // Otomatik pozlama: her çekimin ortasında bir kez ölçülür. Komşu çekimler arasında göz kırpan parlaklık olmasın diye ortalamaya çekilir.
        // Yüzlere düşen ışık da ölçülür: güneşte kalan saç beyaza yanmaz, gölgede kalan yüz dolgu ışığıyla okunur (bkz. worlds.js → faceLight).
        // Ölçüm çekim başına iki küçük çizim ister; çekimin saf işlevidir, kalıcı bellek açıksa (CLI) diskten gelir (çekim başına bir kayıt:
        // bir sahne değişince ötekilerin ölçümü yerinde kalır).
        // Kaydın adında karenin boyu da vardır: yansıma gibi kareyle büyüyen hedefler ölçümü bir basamak oynatabilir; yarım boy açan bir komut
        // (lint) tam boy karenin ışığını değiştirmemelidir.
        const frameSize = renderer.getDrawingBufferSize(new THREE.Vector2()).toArray().join('x');
        const F = [], E = W.shots.map(([shot, camera, C], i) => {
          const measure = () => {
            const t = lerp(shot.t, shot.t1, 0.5); camera.userData.prepare(t);
            const heads = shot.on.filter((n) => C.actors[n] && !C.actors[n].isProp && visibleAt(C.actors[n], t)).slice(0, 3).map((n) => { const L = spot(C, n, t); return { x: L.x, z: L.z, y: W.ground(L.x, L.z) + C.heights[n] * 0.85 - (L.low ?? 0) }; });
            const f = W.faceLight(renderer, camera, heads), e = W.meter(renderer, camera, f);
            return [Float64Array.from([e, f ? 1 : 0, f?.mean ?? 0, f?.peak ?? 0])];
          };
          const [m] = C.sig ? cachedArrays(`expo:${C.sig}:${frameSize}:${digest(JSON.stringify([shot.t, shot.t1, shot.fix, shot.on, shot.type]))}`, measure) : measure();
          F[i] = m[1] ? { mean: m[2], peak: m[3] } : null; return m[0];
        });
        const G = Math.exp(E.reduce((s, e) => s + Math.log(e), 0) / E.length);
        W.shots.forEach(([shot], i) => { shot.exposure = Math.min(E[i], G * 1.2); shot.light = W.fillFor(F[i], shot.exposure); });
        for (const [shot] of W.shots) if (shot.glide) { shot.exposure = shot.glide.from.exposure; shot.light = shot.glide.from.light; } // süzülen çekim öncekinin ışığını sürdürür: parlaklık sıçramaz
        W.live = null;
      }

      // Kurulumdan kalan hâl çizimi etkilemesin: işlemcide pozlanan köşeler (kulak gibi, yalnız kamera aranırken güncellenen parçalar) her
      // kurulumda aynı ana, sahnenin ilk çekiminin başına getirilir. Böylece çözüm bellekten gelse de hesaplansa da aynı kare çizilir.
      for (const C of parts) if (C.probe && C.shots.length) { C.drafting = true; C.probe.at(0, C.shots[0].t); C.drafting = false; }
      tick('shots');
      await patternsReady(); // SVG ve ikon desenleri çizilmeden ilk kare alınmaz
      const overlay = createOverlay(aspect);
      stage.overlay = overlay;
      const brush = look?.paint, folk = brush?.stroke && parts.some((C) => C.names.some((n) => C.actors[n].spec.kind === 'person')); // insan yüzü geniş fırça darbesinde kaybolur: darbeler küçülür
      stage.paint = folk ? { ...brush, size: brush.size * 0.5, stretch: Math.min(brush.stretch ?? 2.5, 2.2) } : brush ?? null;
      if (look?.fx?.tone === 'neutral' || (D && !look && !parts[0].world)) renderer.toneMapping = THREE.NeutralToneMapping; // düz renkli diller: palet olduğu gibi kalsın
      // Tasarımda başlık paletten renk ve tohumdan yazı tipi alır.
      const DT = D && D.place !== 'world' ? { color: D.palette.dark ? '#ffffff' : D.ink, ink: D.palette.dark ? D.ink : D.cast[0].color } : null;
      const TS = { font: '900 240px Inter', color: '#ffffff', ink: '#2b1b3a', spacing: 0.03, intensity: 0.98, ...DT, ...look?.title, ...(typo && { font: typo.title(240), spacing: typo.spacing }) }, SS = { font: '700 80px Inter', color: '#ffffff', ink: '#2b1b3a', ...DT, ...look?.sub, ...(typo && { font: typo.text(80) }) };
      const hud = { depthTest: false, hud: true }, narrow = Math.min(1, aspect / 1.2);
      // Başlık perdesi: döşenmiş odalarda başlık duvardaki tabloların üstüne biner; arkasına yumuşak kenarlı bir bant girer.
      const scrimTex = (() => { const c = document.createElement('canvas'); c.width = 8; c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.3, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 8, 128); return new THREE.CanvasTexture(c); })();
      const quiet = (c) => { let k = 0.45, v = mix(c, '#000000', k); while (k < 0.9 && luma(v) > 0.03) v = mix(c, '#000000', (k += 0.05)); return v; }; // bant gölgedir, renk değil: karanlık odada altın rengi bir şerit başlıktan parlak görünüyordu
      const scrimOn = spec.titleScrim ?? true, scrimK = DT ? 0.7 : 0.34, scrimC = luma(TS.color) > 0.5 ? (DT ? quiet(TS.ink) : TS.ink) : '#ffffff'; // yazının tersine: koyu yazıya açık bant
      // Kontur: başlık hangi dekorun önüne düşerse düşsün okunur. Açık yazıya koyu, koyu yazıya açık çizilir; tasarımın gölge rengi buna uymuyorsa (lacivert yazıya mavi) kullanılmaz.
      const edge = (S) => (luma(S.color) > 0.35 ? (contrast(S.color, S.ink) >= 3 ? S.ink : '#1a1326') : luma(S.ink) > 0.6 ? S.ink : '#ffffff'), edgeT = edge(TS), edgeS = edge(SS);
      for (const T of parts.flatMap((C) => C.titles)) {
        const f0 = T.t * fps, f1 = (T.t + T.dur) * fps;
        if (scrimOn) {
          const sz = titleSize(T.text, aspect), rows = titleBases(T.text, sz, aspect), y1 = rows[0] + sz * 0.75, y0 = T.sub ? rows.at(-1) - sz * 0.8 - 0.02 * narrow : rows.at(-1); // yazıların gerçek yüksekliği (alt satır dahil)
          const sign = smoothstep(0.04, 0.2, parts.find((C) => C.titles.includes(T)).probe?.written(T) ?? 0), bandK = lerp(scrimK, Math.max(scrimK, 0.8), sign); // yazılı bir levhanın önünde bant koyulaşır: iki yazı birbirine karışmaz
          const own = sz * (T.sub ? 3.3 : 1.7) * (1 + 0.5 * sign), need = (y1 - y0) / 0.5, hh = Math.max(own, need); // dik kadrajda alt satır başlığa göre büyüktür: bant ona göre açılır
          const band = new THREE.Mesh(new THREE.PlaneGeometry(aspect * 2.2, hh), new THREE.MeshBasicMaterial({ map: scrimTex, color: scrimC, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
          band.position.set(0, need > own + 1e-6 ? (y0 + y1) / 2 : 0.6 + sz * (T.sub ? -0.12 : 0.36), -2);
          overlay.add(band, ({ frame }) => { band.visible = frame >= f0 - 1 && frame <= f1; band.material.opacity = bandK * smoothstep(f0, f0 + fps * 0.35, frame) * (1 - smoothstep(f1 - fps * 0.4, f1, frame)); });
        }
        const size = titleSize(T.text, aspect), bases = titleBases(T.text, size, aspect);
        if (!scrimOn) { const v = parts.find((C) => C.titles.includes(T)).probe?.written(T) ?? 0; if (v > 0.1) T.sign = v; } // vithree lint: bantsız başlık yazılı bir levhanın önünde
        T.band = titleBand(T, aspect); // vithree lint: başlığın ekrandaki yeri
        const ink = overlay.add(titleLetters(T.text, size, { font: TS.font, letterSpacing: TS.spacing, color: TS.ink, ...hud }), null);
        ink.position.set(size * 0.045, bases[0] - size * 0.06, -1);
        for (const k of ink.children) k.renderOrder = 998; // sıra: gölge, kontur, harf
        const main = overlay.add(titleLetters(T.text, size, { font: TS.font, letterSpacing: TS.spacing, color: TS.color, intensity: TS.intensity, stroke: { color: edgeT, width: clamp(0.013 / size, 0.045, 0.16) }, ...hud }), ({ frame }) => {
          const out = 1 - smoothstep(f1 - fps * 0.4, f1, frame);
          main.visible = ink.visible = frame >= f0 - 1 && frame <= f1;
          /* Harfler sırayla girer (20'de bir saniye arayla); uzun başlıkta ara kısalır ki son harf de başlık sönmeden yerine otursun. */
          const gapF = Math.min(fps / 20, (fps * Math.max(0.2, T.dur - 0.85)) / Math.max(1, main.children.length));
          for (const m of main.children) {
            const s = spring({ frame: frame - f0 - m.userData.i * gapF, fps, stiffness: 170, damping: 12 });
            m.position.y = (m.userData.y0 ?? 0) + (1 - s) * -0.2;
            m.scale.setScalar(0.6 + 0.4 * s);
            m.material.opacity = clamp(s * 1.5) * out;
            const k = ink.children[m.userData.i];
            if (k) { k.position.y = m.position.y; k.scale.copy(m.scale); k.material.opacity = m.material.opacity * 0.85; }
          }
        });
        main.position.y = bases[0];
        if (T.sub) {
          const subInk = overlay.add(textPlane(T.sub, { font: SS.font, size: 0.085 * narrow, color: SS.ink, ...hud }), null);
          const sub = overlay.add(textPlane(T.sub, { font: SS.font, size: 0.085 * narrow, color: SS.color, stroke: { color: edgeS, width: clamp(0.0136 / (0.085 * narrow), 0.16, 0.28) }, ...hud }), ({ frame }) => { // kontur: açık zeminde de okunur
            sub.material.opacity = smoothstep(f0 + fps * 0.5, f0 + fps * 0.9, frame) * (1 - smoothstep(f1 - fps * 0.4, f1, frame));
            subInk.material.opacity = sub.material.opacity * 0.9;
          });
          sub.position.y = bases.at(-1) - size * 0.8;
          subInk.position.set(0.006, sub.position.y - 0.007, -1);
        }
      }
      // Kartlar: dekoru tümüyle örten düz renkli perde ve ortalanmış yazı. Adımın başında belirir, adım bitince
      // (sonraki adımın ilk anlarında) çözülür: sonraki adımdaki çekim değişimi perdenin arkasında kalır.
      const cardBg = D ? (D.palette.dark ? D.backdrop : D.ink) : look?.title?.ink ?? '#14122b', CF = 0.35;
      for (const K of parts.flatMap((C) => C.cards)) {
        const f0 = (K.t0 ?? K.t) * fps, f1 = (K.t + K.dur) * fps, fi = fps * CF, first = K.t < 0.5; // film kartla açılıyorsa perde baştan kapalıdır
        const bg = K.color ?? cardBg, fg = K.ink ?? (luma(bg) > 0.5 ? '#1c1430' : '#ffffff');
        const alpha = (frame) => (first ? 1 : smoothstep(f0, f0 + fi, frame)) * (1 - smoothstep(f1, f1 + fi, frame));
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(aspect * 2.1, 2.1), new THREE.MeshBasicMaterial({ color: bg, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        sheet.position.z = -6; sheet.renderOrder = 1500;
        overlay.add(sheet, ({ frame }) => { sheet.visible = frame >= f0 - 1 && frame <= f1 + fi; sheet.material.opacity = alpha(frame); });
        const rows = K.title ? titleRows(K.title) : [], size = K.title ? cardSize(K.title, aspect) : 0, deep = (rows.length - 1) * size * 1.08, y0 = (K.sub && K.title ? size * 0.15 : -size * 0.35) - deep / 2; // y0: son satırın tabanı
        const put = (text, font, sz, y, delay) => {
          const m = overlay.add(textPlane(text, { font, size: sz, color: fg, ...hud }), ({ frame }) => {
            const a = alpha(frame) * (first ? smoothstep(0, fps * 0.5, frame) : smoothstep(f0 + fps * delay, f0 + fps * (delay + 0.35), frame));
            m.visible = a > 0.002; m.material.opacity = a; m.position.y = y - (1 - a) * 0.02;
          });
          m.renderOrder = 1600; m.position.set(0, y, -5);
        };
        rows.forEach((row, i) => put(row, TS.font, size, y0 + deep - i * size * 1.08, 0.12));
        if (K.sub) { // dikey videoda uzun alt yazı iki satıra bölünür: tek satırda telefonda okunmaz
          const words = K.sub.split(' '), half = words.map((_, i) => i).slice(1).sort((a, b) => { const d = (i) => Math.abs(words.slice(0, i).join(' ').length - K.sub.length / 2); return d(a) - d(b); })[0], L = aspect < 0.8 && K.sub.length > 24 && half ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [K.sub], sz = Math.min(0.085 * narrow, (aspect * 3.2) / Math.max(12, longest(L)) * 0.5), top = K.title ? y0 - (L.length > 1 ? size * 0.3 + sz * 1.2 : size * 0.62) : -0.03;
          L.forEach((row, i) => put(row, SS.font, sz, top - i * sz * 1.35, 0.3));
        }
      }
      if (spec.subtitles !== false) {
        const lines = parts.flatMap((C) => C.subtitles).map((s) => ({ from: Math.round(s.t0 * fps), to: Math.round(s.t1 * fps), end: Math.round(s.end * fps), text: s.text, speaker: s.speaker, color: s.color, italic: s.italic, textColor: s.textColor }));
        const subs = new Subtitles(lines, { aspect, height: 0.3 * narrow, y: aspect < 1 ? -0.62 : -0.76, style: typo ? { ...look?.subtitle, font: typo.text(60) } : look?.subtitle, ...SO, ...(subType && { font: subType.text(60) }) });
        overlay.add(subs, (ctx) => subs.update(ctx));
      }

      return {
        ...(films.length && { prepare: (ctx) => Promise.all(films.map((c) => c.prepare(ctx.frame / fps))) }),
        render(ctx) {
          stage.fx.aberration = look?.fx?.aberration ?? 0.0004;
          stage.fx.vignette = look?.fx?.vignette ?? 0.4;
          stage.fx.grain = look?.fx?.grain ?? 0.004;
          stage.fx.bloom = look?.fx?.bloom ?? 0.16;
          stage.fx.grade = grade;
          stage.fx.fade = Math.min(1, ctx.frame / (fps * 0.4)) * clamp((durationInFrames - 2 - ctx.frame) / (fps * 0.7));
          stage.render(ctx);
        },
      };
    },
  });
}
