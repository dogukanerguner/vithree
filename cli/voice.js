// vithree voice <film> — senaryodaki replikleri seslendirir ve films/voices/<film>/ altına kaydeder.
//   --provider elevenlabs (varsayılan; ELEVENLABS_API_KEY ortam değişkeni ya da .env)
//   --provider say        (macOS'in yerleşik sesi; çevrimdışı deneme için)
//   --provider import --from <klasör>   oyuncu başına tek kayıttan (bkz. --script) repliklere böler
//   --only e1,pip-3       yalnızca bu replikler (kimlikler: --list); var olan kaydın yerine geçer
//   --list                repliklerin kimliklerini ve kayıt durumunu yazar, hiçbir şey üretmez
//   --script              elle seslendirme için oyuncu başına okunacak metni yazar
//   --force               var olan kayıtları yeniden üretir
// vithree voice import <klasör> --film <film> — başka yerde yapılmış kayıtları (wav, mp3, m4a…) bankaya alır; API anahtarı gerekmez.
//   Dosyalar replik kimliğiyle adlandırılır (e1.wav, pip-3.mp3) ya da klasördeki index.json hangi dosyanın hangi replik olduğunu söyler:
//   { "e1": "take-07.wav" } ya da [{ "file": "take-07.wav", "id": "e1" } | { "file": …, "speaker": "pip", "text": "Hello!" }]
//   Baştaki ve sondaki sessizlik kırpılır, düzeyler eşitlenir.
// Her kayıt için süre ve ağız açıklığı zarfı (60 Hz) manifest.json'a yazılır; film bunlarla
// repliklerin zamanlamasını ve dudak senkronunu kurar.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, extname, relative, resolve } from 'node:path';
import { resolveVoices } from '../src/kit/voicelines.js';

const API = process.env.ELEVENLABS_API_URL ?? 'https://api.elevenlabs.io';

function loadEnv(root) {
  const f = resolve(root, '.env');
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const decode = (file, rate = 16000) => {
  let pcm;
  try { pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(rate), '-'], { maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { throw new Error(e.code === 'ENOENT' ? 'ffmpeg not found on the PATH' : `${file} is not a readable audio file (${String(e.stderr ?? e.message).trim().split('\n')[0]})`); }
  return new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.byteLength & ~3)));
};
/** 1/60 sn'lik RMS dizisi, konuşmanın yüksek düzeyi (ref) ve sesin ilk/son dilimi. */
function outline(s, rate) {
  const hop = Math.round(rate / 60), rms = [];
  for (let i = 0; i < s.length; i += hop) {
    let sum = 0; const n = Math.min(hop, s.length - i);
    for (let k = 0; k < n; k++) sum += s[i + k] * s[i + k];
    rms.push(Math.sqrt(sum / n));
  }
  const sorted = [...rms].sort((a, b) => a - b), ref = sorted[Math.floor(sorted.length * 0.95)] || 1e-6;
  const first = Math.max(0, rms.findIndex((v) => v > ref * 0.08) - 1);
  let last = rms.length - 1;
  while (last > first && rms[last] < ref * 0.06) last--;
  return { rms, ref, first, last, hop };
}
/** Kaydı çözer: süre, baştaki sessizlik ve 60 Hz ağız zarfı. */
function measure(file) {
  const { rms, ref, first, last } = outline(decode(file), 16000);
  const env = rms.slice(first, last + 2).map((v) => +Math.min(1, Math.pow(v / ref, 0.6)).toFixed(2));
  return { lead: +(first / 60).toFixed(3), duration: +(env.length / 60).toFixed(3), env };
}
// İçe alınan kayıt: sessizlik kırpılır; konuşulan anların RMS'i -20 dBFS'e getirilir (örnek filmlerin kayıtlarıyla aynı düzey),
// tepe -1,5 dBFS'i geçmez. Dönen: yapılanların özeti.
const SPEECH_RMS = 0.1, PEAK = 0.84;
function normaliseTake(src, out) {
  const rate = 44100, x = decode(src, rate), { rms, ref, first, last, hop } = outline(x, rate);
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.001) throw new Error(`${src} is silent`);
  const loud = rms.slice(first, last + 1).filter((v) => v > ref * 0.2), level = Math.sqrt(loud.reduce((a, v) => a + v * v, 0) / (loud.length || 1));
  const gain = Math.min(SPEECH_RMS / level, PEAK / peak), a = Math.max(0, first * hop - Math.round(rate * 0.04)), b = Math.min(x.length, (last + 1) * hop + Math.round(rate * 0.12));
  const y = new Float32Array(b - a), edge = Math.round(rate * 0.005);
  for (let i = 0; i < y.length; i++) y[i] = x[a + i] * gain * Math.min(1, (i + 1) / edge, (y.length - i) / edge); // uçlarda 5 ms: tık sesi kalmasın
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', String(rate), '-i', 'pipe:0', '-b:a', '128k', out], { input: Buffer.from(y.buffer), encoding: 'buffer' });
  if (r.status !== 0) throw new Error(`ffmpeg could not write ${out}: ${r.stderr}`);
  return { gain: 20 * Math.log10(gain), cut: (x.length - y.length) / rate };
}

const AUDIO = ['.wav', '.mp3', '.m4a', '.aac', '.ogg', '.flac', '.aif', '.aiff'];
const hash = (text) => createHash('sha1').update(text).digest('hex').slice(0, 8);
const safe = (id) => id.replace(/[^\w.-]+/g, '_');
const short = (t) => (t.length > 48 ? `${t.slice(0, 47)}…` : t);

/** Bankadaki yer: manifest, eşleme ve bir kaydı yazma. Kayıt yapıldıkça manifest diske yazılır: yarıda kesilen iş kaybolmaz. */
function openBank(root, id, lines, { fresh = false } = {}) {
  const dir = resolve(root, 'films/voices', id), mf = resolve(dir, 'manifest.json');
  const manifest = existsSync(mf) && !fresh ? JSON.parse(readFileSync(mf, 'utf8')) : { provider: null, voices: {}, lines: {} };
  manifest.voices ??= {}; manifest.lines ??= {};
  const V = resolveVoices(lines.map(({ key, speaker, text, id, given }) => ({ key, speaker, text, id: given ? id : null })), manifest.lines);
  const save = () => { mkdirSync(dir, { recursive: true }); writeFileSync(mf, JSON.stringify(manifest) + '\n'); };
  const files = () => new Set(Object.values(manifest.lines).map((v) => v.file));
  return {
    dir, manifest, V, save,
    has: (l) => !!l.take && existsSync(resolve(dir, l.take.file)),
    fileFor: (l) => (l.given ? `${safe(l.id)}-${hash(l.text)}.mp3` : `${l.speaker}-${hash(l.text)}.mp3`),
    /** Repliğin yeni kaydını yazar; metni değişmiş eski kaydın yerini alır. */
    put(l, file, extra = {}) {
      const old = l.entry && l.recorded !== l.text && !V.lines.some((o) => o !== l && o.entry === l.entry) ? l.entry : null, was = old && manifest.lines[old]?.file;
      if (old) delete manifest.lines[old];
      manifest.lines[l.key] = { id: l.id, speaker: l.speaker, text: l.text, file, ...measure(resolve(dir, file)), ...extra };
      if (was && !files().has(was)) rmSync(resolve(dir, was), { force: true });
      Object.assign(l, { take: manifest.lines[l.key], recorded: l.text, entry: l.key });
      save();
      return manifest.lines[l.key];
    },
  };
}
const pickOnly = (V, only) => {
  if (only == null) return null;
  const want = String(only === true ? '' : only).split(',').map((x) => x.trim()).filter(Boolean), bad = want.filter((w) => !V.lines.some((l) => l.id === w));
  if (!want.length) throw new Error('--only needs line ids, e.g. --only e1,pip-3 (list them with --list)');
  if (bad.length) throw new Error(`No line with the id ${bad.map((b) => `"${b}"`).join(', ')} (known: ${V.lines.map((l) => l.id).join(', ')})`);
  return new Set(want);
};
function listLines(id, bank) {
  const w = Math.max(4, ...bank.V.lines.map((l) => l.id.length));
  for (const l of bank.V.lines) console.log(`  ${l.id.padEnd(w)}  ${!bank.has(l) ? 'no recording ' : l.recorded !== l.text ? 'text changed ' : `${(l.take.duration ?? 0).toFixed(2).padStart(6)} s     `}  ${l.speaker}: "${l.text}"`);
  for (const u of bank.V.unused) console.log(`  ⚠ a recording matches no line: ${u.speaker}: "${u.text}"`);
  console.log(`${id}: ${bank.V.lines.length} lines, ${bank.V.lines.filter((l) => bank.has(l)).length} recorded`);
}

/** Klasördeki dosyaları repliklerle eşler: önce index.json / manifest.json, sonra dosya adı (kimlik). */
function matchFiles(folder, V) {
  const files = readdirSync(folder).filter((f) => AUDIO.includes(extname(f).toLowerCase())).sort(), pairs = new Map(), notes = [], claimed = new Set();
  const byId = (id) => V.lines.find((l) => l.id === id) ?? V.lines.find((l) => l.id.toLowerCase() === String(id).toLowerCase());
  const idx = ['index.json', 'manifest.json'].map((f) => resolve(folder, f)).find((f) => existsSync(f));
  if (idx) {
    let data; try { data = JSON.parse(readFileSync(idx, 'utf8')); } catch (e) { throw new Error(`${idx}: ${e.message}`); }
    if (data && !Array.isArray(data) && data.lines) data = data.lines;                          // başka bir filmin ses bankası da olur
    const rows = Array.isArray(data) ? data : Object.entries(data ?? {}).map(([k, v]) => { const row = typeof v === 'string' ? { file: v } : { ...v }; const i = k.indexOf('|'); return i > 0 ? { speaker: k.slice(0, i), text: k.slice(i + 1), ...row } : { id: k, ...row }; });
    for (const row of rows) {
      const file = row?.file && resolve(folder, String(row.file));
      const line = (row?.id != null && byId(row.id)) || (row?.text != null && V.lines.find((l) => l.text === row.text && (row.speaker == null || l.speaker === row.speaker)));
      const name = `${basename(idx)}: ${row?.id ?? (row?.text ? `"${short(String(row.text))}"` : JSON.stringify(row))}`;
      if (!file) { notes.push(`${name} has no "file"`); continue; }
      const rel = relative(folder, file); claimed.add(rel);
      if (!existsSync(file)) notes.push(`${name}: ${row.file} not found`); else if (!line) notes.push(`${name} matches no line`); else pairs.set(line, file);
    }
  }
  for (const f of files) {
    if (claimed.has(f)) continue;
    const stem = basename(f, extname(f)), line = byId(stem) ?? V.lines.find((l) => stem === `${l.speaker}-${hash(l.text)}`);
    if (!line) notes.push(`${f} matches no line id`); else if (pairs.has(line)) notes.push(`${f} skipped: ${line.id} already has ${basename(pairs.get(line))}`); else pairs.set(line, resolve(folder, f));
  }
  return { pairs, notes, count: files.length };
}

export async function importVoices({ root, folder, id, opt, readScreenplay }) {
  const from = resolve(process.cwd(), folder);
  if (!existsSync(from)) throw new Error(`${from} not found`);
  const film = await readScreenplay(id);
  if (!film) throw new Error(`"${id}" is not a screenplay film`);
  const bank = openBank(root, id, film.lines), only = pickOnly(bank.V, opt.only), { pairs, notes, count } = matchFiles(from, bank.V);
  if (!count && !pairs.size) throw new Error(`No recordings in ${from} (${AUDIO.join(', ')})`);
  if (!pairs.size) throw new Error(`None of the ${count} recordings matches a line.\n  ${notes.join('\n  ')}\n  Name files after line ids: ${bank.V.lines.map((l) => l.id).join(', ')} (or add an index.json: { "${bank.V.lines[0]?.id ?? 'e1'}": "file.wav" })`);
  mkdirSync(bank.dir, { recursive: true });
  let made = 0;
  for (const l of bank.V.lines) {
    if (!pairs.has(l) || (only && !only.has(l.id))) continue;
    const file = bank.fileFor(l), did = normaliseTake(pairs.get(l), resolve(bank.dir, file)), e = bank.put(l, file, { by: 'import' });
    made++;
    console.log(`  ✔ ${l.id}  "${short(l.text)}"  ← ${basename(pairs.get(l))}  (${e.duration.toFixed(2)} s · ${did.gain >= 0 ? '+' : ''}${did.gain.toFixed(1)} dB · ${did.cut.toFixed(2)} s of silence cut)`);
  }
  for (const n of notes) console.log(`  ⚠ ${n}`);
  const missing = bank.V.lines.filter((l) => !bank.has(l));
  if (missing.length) console.log(`  ⚠ ${missing.length} line${missing.length === 1 ? ' has' : 's have'} no recording: ${missing.map((l) => `${l.id} "${short(l.text)}"`).join(', ')}`);
  bank.manifest.provider ??= 'import'; bank.save();
  console.log(`✔ films/voices/${id}/  ${made} imported. Render the film to hear them.`);
}

const providers = {
  async elevenlabs({ lines, opt, manifest }) {
    const key = process.env.ELEVENLABS_API_KEY;
    if (!key) throw new Error('ELEVENLABS_API_KEY is not set (put it in .env — that file is git-ignored)');
    const call = async (path, init = {}) => {
      const res = await fetch(API + path, { ...init, headers: { 'xi-api-key': key, 'content-type': 'application/json', ...init.headers } });
      if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
      return res;
    };
    const { voices } = await (await call('/v2/voices?page_size=100')).json();
    if (!voices?.length) throw new Error('No voices available on this ElevenLabs account');
    const pick = (actor, i) => {
      const want = actor.voice?.eleven ?? manifest.voices?.[actor.name];
      if (want) {
        const v = voices.find((x) => x.voice_id === want) ?? voices.find((x) => x.name.toLowerCase().includes(String(want).toLowerCase()));
        if (!v) throw new Error(`Voice "${want}" for ${actor.name} not found. Available: ${voices.map((x) => x.name).join(', ')}`);
        return v;
      }
      // Seçilmemişse: robotlara erkek, diğerlerine kadın/genç sesler; oyuncu sırasına göre dağıtılır.
      const gender = actor.kind === 'robot' ? 'male' : 'female';
      const pool = voices.filter((x) => x.labels?.gender === gender);
      const list = pool.length ? pool : voices;
      return list[i % list.length];
    };
    const chosen = {};
    return {
      describe: (actor, i) => { chosen[actor.name] ??= pick(actor, i); return chosen[actor.name].name; },
      voiceIds: () => Object.fromEntries(Object.entries(chosen).map(([n, v]) => [n, v.voice_id])),
      async speak(actor, i, text, out) {
        const v = (chosen[actor.name] ??= pick(actor, i));
        const res = await call(`/v1/text-to-speech/${v.voice_id}?output_format=mp3_44100_128`, {
          method: 'POST',
          body: JSON.stringify({ text, model_id: opt.model ?? 'eleven_multilingual_v2', voice_settings: { stability: 0.4, similarity_boost: 0.75, style: 0.45, use_speaker_boost: true } }),
        });
        writeFileSync(out, Buffer.from(await res.arrayBuffer()));
      },
    };
  },
  // API anahtarı olmadan: her oyuncunun bütün replikleri tek kayıtta (ör. ElevenLabs sitesinden indirilmiş),
  // aralarında duraklamayla. `--script` okunacak metni verir; kayıt --from <klasör>/<oyuncu>.mp3 olarak beklenir
  // ve sessizliklerden repliklere bölünür.
  async import({ lines: actors, opt }) {
    const from = resolve(process.cwd(), String(opt.from ?? '.'));
    const cuts = {};
    for (const actor of actors) {
      if (!actor.lines.length) continue;
      const src = resolve(from, `${actor.name}.mp3`);
      if (!existsSync(src)) throw new Error(`${src} not found (one recording per character, named after it)`);
      const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', src, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], { maxBuffer: 1 << 28 });
      const x = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 2), hop = 160, rms = [];
      for (let i = 0; i + hop <= x.length; i += hop) { let q = 0; for (let k = 0; k < hop; k++) q += x[i + k] ** 2; rms.push(Math.sqrt(q / hop)); }
      const ref = [...rms].sort((p, q) => p - q)[Math.floor(rms.length * 0.95)] || 1e-6, loud = rms.map((v) => v > ref * 0.05);
      // En uzun (replik sayısı − 1) sessizlik, replik sınırlarıdır.
      const gaps = []; let g0 = -1;
      const first = loud.indexOf(true), last = loud.lastIndexOf(true);
      for (let i = first; i <= last; i++) { if (!loud[i]) { if (g0 < 0) g0 = i; } else if (g0 >= 0) { gaps.push([g0, i]); g0 = -1; } }
      const need = actor.lines.length - 1;
      const bounds = gaps.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0])).slice(0, need).sort((p, q) => p[0] - q[0]);
      if (bounds.length < need || (need && (bounds.at(-1)[1] - bounds.at(-1)[0]) * 0.01 < 0.45)) throw new Error(`${actor.name}.mp3: expected ${need} clear pauses between ${actor.lines.length} lines, found fewer. Re-record with longer pauses.`);
      const edges = [first, ...bounds.flat(), last + 1], segs = [];
      for (let i = 0; i < edges.length; i += 2) segs.push([Math.max(0, edges[i] * 0.01 - 0.06), edges[i + 1] * 0.01 + 0.12]);
      cuts[actor.name] = { src, segs };
    }
    return {
      describe: (actor) => `${actor.name}.mp3`, voiceIds: () => ({}),
      async speak(actor, i, text, out) {
        const { src, segs } = cuts[actor.name], [t0, t1] = segs[actor.lines.indexOf(text)];
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', t0.toFixed(3), '-to', t1.toFixed(3), '-i', src, '-ac', '1', '-b:a', '128k', out]);
      },
    };
  },
  async say() {
    if (process.platform !== 'darwin') throw new Error('--provider say needs macOS');
    const names = { robot: ['Daniel', 'Fred'], other: ['Samantha', 'Karen', 'Moira'] };
    const pick = (actor, i) => actor.voice?.say ?? (actor.kind === 'robot' ? names.robot[i % 2] : names.other[i % 3]);
    return {
      describe: pick, voiceIds: () => ({}),
      async speak(actor, i, text, out) {
        const aiff = out.replace(/\.mp3$/, '.aiff');
        const r = spawnSync('say', ['-v', pick(actor, i), '-o', aiff, text]);
        if (r.status !== 0) throw new Error(`say failed: ${r.stderr}`);
        execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', aiff, '-ac', '1', '-b:a', '128k', out]);
        execFileSync('rm', [aiff]);
      },
    };
  },
};

export async function voice({ root, id, opt, readScreenplay }) {
  loadEnv(root);
  const name = opt.provider ?? 'elevenlabs';
  if (!providers[name]) throw new Error(`Unknown provider "${name}" (known: ${Object.keys(providers).join(', ')})`);
  const film = await readScreenplay(id); // { actors: [{ name, kind, voice }], lines: [{ id, key, speaker, text, given }] }
  if (!film) throw new Error(`"${id}" is not a screenplay film`);
  const actors = film.actors.map((a) => ({ ...a, lines: [...new Set(film.lines.filter((l) => l.speaker === a.name).map((l) => l.text))] }));
  if (opt.list) return listLines(id, openBank(root, id, film.lines));
  if (opt.script) {
    // Elle seslendirme için metin: oyuncu başına bir blok, replikler arasında duraklama.
    for (const actor of actors) if (actor.lines.length) console.log(`\n── ${actor.name} (${actor.kind}) → save as ${actor.name}.mp3\n${actor.lines.join(' <break time="1.5s" /> ')}`);
    console.log(`\nThen: vithree voice ${id} --provider import --from <folder with the recordings>`);
    console.log(`Or one file per line, named after its id (vithree voice ${id} --list), then: vithree voice import <folder> --film ${id}`);
    return;
  }
  const bank = openBank(root, id, film.lines), { manifest } = bank, only = pickOnly(bank.V, opt.only);
  // İçe alınan kayıtlar yeniden üretilemez: yalnızca --only ile adı verilirse değiştirilir. Seslendirici değişince ötekiler
  // yeniden kaydedilir (aynı filmde iki ayrı ses olmasın); --only ile çağrılınca yalnızca adı verilenler.
  const theirs = (l) => name !== 'import' && (l.take?.by ?? manifest.provider) === 'import' && bank.has(l), again = !only && (opt.force || (manifest.provider && manifest.provider !== name));
  if (again && manifest.provider !== name) manifest.voices = {};
  const tts = await providers[name]({ lines: actors, opt, manifest });
  let made = 0, kept = 0, guarded = 0;
  mkdirSync(bank.dir, { recursive: true });
  for (const [i, actor] of actors.entries()) {
    const mine = bank.V.lines.filter((l) => l.speaker === actor.name), todo = mine.filter((l) => {
      if (only) return only.has(l.id);
      if (theirs(l)) { guarded++; return false; }
      const keep = !again && bank.has(l) && l.recorded === l.text;
      if (keep) kept++;
      return !keep;
    });
    if (!todo.length) continue;
    console.log(`  ${actor.name} → ${tts.describe(actor, i)}`);
    for (const l of todo) {
      const file = bank.fileFor(l);
      await tts.speak(actor, i, l.text, resolve(bank.dir, file));
      const e = bank.put(l, file, { by: name });
      made++;
      console.log(`    ✔ ${l.id}  "${l.text}"  (${e.duration.toFixed(2)} s)`);
    }
  }
  if (!only || !manifest.provider) manifest.provider = name;
  manifest.voices = { ...manifest.voices, ...tts.voiceIds() };
  bank.save();
  console.log(`✔ films/voices/${id}/  ${made} recorded, ${kept} kept${guarded ? `, ${guarded} imported lines left alone (name them with --only to replace them)` : ''}. Render the film to hear them.`);
  for (const u of bank.V.unused) console.log(`  ⚠ a recording matches no line: ${u.speaker}: "${short(u.text)}"`);
}
