// vithree voice <film> — senaryodaki replikleri seslendirir ve films/voices/<film>/ altına kaydeder.
//   --provider elevenlabs (varsayılan; ELEVENLABS_API_KEY ortam değişkeni ya da .env)
//   --provider say        (macOS'in yerleşik sesi; çevrimdışı deneme için)
//   --force               var olan kayıtları yeniden üretir
// Her kayıt için süre ve ağız açıklığı zarfı (60 Hz) manifest.json'a yazılır; film bunlarla
// repliklerin zamanlamasını ve dudak senkronunu kurar.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const API = process.env.ELEVENLABS_API_URL ?? 'https://api.elevenlabs.io';

function loadEnv(root) {
  const f = resolve(root, '.env');
  if (!existsSync(f)) return;
  for (const line of readFileSync(f, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

/** Kaydı çözer: süre, baştaki sessizlik ve 60 Hz ağız zarfı. */
function measure(file) {
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], { maxBuffer: 1 << 28 });
  const s = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.byteLength >> 2), rate = 16000, hop = Math.round(rate / 60);
  const rms = [];
  for (let i = 0; i < s.length; i += hop) {
    let sum = 0, n = Math.min(hop, s.length - i);
    for (let k = 0; k < n; k++) sum += s[i + k] * s[i + k];
    rms.push(Math.sqrt(sum / n));
  }
  const sorted = [...rms].sort((a, b) => a - b), ref = sorted[Math.floor(sorted.length * 0.95)] || 1e-6;
  const first = Math.max(0, rms.findIndex((v) => v > ref * 0.08) - 1);
  let last = rms.length - 1;
  while (last > first && rms[last] < ref * 0.06) last--;
  const env = rms.slice(first, last + 2).map((v) => +Math.min(1, Math.pow(v / ref, 0.6)).toFixed(2));
  return { lead: +(first / 60).toFixed(3), duration: +(env.length / 60).toFixed(3), env };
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
  const actors = await readScreenplay(id); // [{ name, kind, voice, lines: [text] }]
  if (!actors) throw new Error(`"${id}" is not a screenplay film`);
  const dir = resolve(root, 'films/voices', id), mf = resolve(dir, 'manifest.json');
  mkdirSync(dir, { recursive: true });
  const manifest = existsSync(mf) && !opt.force ? JSON.parse(readFileSync(mf, 'utf8')) : { provider: name, voices: {}, lines: {} };
  if (manifest.provider !== name) { manifest.provider = name; manifest.voices = {}; manifest.lines = {}; }
  const tts = await providers[name]({ lines: actors, opt, manifest });
  let made = 0, kept = 0;
  for (const [i, actor] of actors.entries()) {
    if (!actor.lines.length) continue;
    console.log(`  ${actor.name} → ${tts.describe(actor, i)}`);
    for (const text of actor.lines) {
      const key = `${actor.name}|${text}`, file = `${actor.name}-${createHash('sha1').update(text).digest('hex').slice(0, 8)}.mp3`, out = resolve(dir, file);
      if (manifest.lines[key] && existsSync(out)) { kept++; continue; }
      await tts.speak(actor, i, text, out);
      manifest.lines[key] = { file, ...measure(out) };
      made++;
      console.log(`    ✔ "${text}"  (${manifest.lines[key].duration.toFixed(2)} s)`);
    }
  }
  manifest.voices = { ...manifest.voices, ...tts.voiceIds() };
  writeFileSync(mf, JSON.stringify(manifest) + '\n');
  console.log(`✔ films/voices/${id}/  ${made} recorded, ${kept} kept. Render the film to hear them.`);
}
