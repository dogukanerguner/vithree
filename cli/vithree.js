#!/usr/bin/env node
// vithree CLI — başsız Chrome'da kareleri GPU ile çizer, ham pikselleri ffmpeg'e akıtır.
//
//   vithree render <kompozisyon> [--out out/x.mp4] [--scale 1] [--concurrency 4]
//                                [--frames 0-599] [--crf 19] [--preset medium] [--debug]
//                                [--splice out/x.mp4 --frames a-b] [--changed]
//   vithree still  <kompozisyon> --frame 120 [--out out/x.png] [--scale 1]

import { spawn, spawnSync, execFile } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createServer as createTcpServer } from 'node:net';
import { WebSocketServer } from 'ws';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { findChrome, softwareGL, SOFTWARE_GL_ARGS } from './chrome.js';
import { audioCommand, loudnessFilter, voiceNotes, withPage } from './audio.js';
import { lintPage, report, stillWarning } from './lint.js';
import { FINGERPRINT_SCALE, checkSpliceable, probeVideo, readSidecar, sameSound, sidecarOf, spliceVideo, toKeyframes, toRanges, writeSidecar } from './splice.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Proje klasörü: filmler (films/), kendi kompozisyonların (compositions/) ve çıktı (out/). Depo içinde deponun kendisi;
// `npx vithree …` başka bir klasörden çağrılınca o klasör. Motor (src/, templates/) her zaman paketten gelir.
const cwd = process.cwd();
// "İçinde mi?" sorusu path.relative ile sorulur: Windows'ta sürücü harfinin büyük/küçük yazımı (c:\ ile C:\) fark etmez.
const fromRoot = relative(root, cwd);
const project = process.env.VITHREE_PROJECT ? resolve(process.env.VITHREE_PROJECT) : fromRoot === '' || (!fromRoot.startsWith('..') && !isAbsolute(fromRoot)) ? root : cwd;
process.env.VITHREE_PROJECT = project;
const RUN = project === root ? 'npm run' : 'npx vithree'; // önerilen komutların öneki

function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      opt[k] = v ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
    } else pos.push(a);
  }
  return { pos, opt };
}

/** Kareler sırasız gelir (paralel sekmeler); ffmpeg'e sırayla yazılır, öne kaçan sekme bekletilir. */
class OrderedSink {
  constructor(stream, first, window) {
    Object.assign(this, { stream, next: first, window, pending: new Map(), waiting: [], written: 0, blocked: 0 });
    this.chain = Promise.resolve();
  }
  push(i, buf) {
    this.pending.set(i, buf);
    this.chain = this.chain.then(() => this.flush());
    return new Promise((res) => {
      this.waiting.push({ i, res });
      this.release();
    });
  }
  async flush() {
    while (this.pending.has(this.next)) {
      const buf = this.pending.get(this.next);
      this.pending.delete(this.next);
      if (!this.stream.write(buf)) {
        // ffmpeg yetişemiyor: tampon boşalana kadar beklenir (--debug bu süreyi "encoder" satırında gösterir)
        const t = performance.now();
        await new Promise((r) => this.stream.once('drain', r));
        this.blocked += performance.now() - t;
      }
      this.next++;
      this.written++;
      this.onProgress?.(this.written);
    }
    this.release();
  }
  release() {
    this.waiting = this.waiting.filter((w) => (w.i < this.next + this.window ? (w.res(), false) : true));
  }
}

/**
 * Kaç sekme? Bütün sekmeler tek GPU sürecini paylaşır: GPU'nun boğduğu sahnede ikinci sekme yalnız JavaScript'in ve okumanın beklemesini
 * örter, fazlası yalnız ısınma ve bellek harcar; JavaScript ağırsa sekme arttıkça hız artar. Isınması, kalan işten uzun sürecek sekme hiç açılmaz.
 * cost: { cpu, gpu } bir karenin süreleri (ms) · frames: çizilecek kare · warmup: ilk sekmenin ısınması (ms). ENCODE: 1080p'de kodlayıcının bir karesi (ms).
 */
function tabsFor({ cpu, gpu }, frames, warmup, ENCODE = 8) {
  const slowest = Math.max(gpu, ENCODE), tabs = Math.min(4, Math.max(2, Math.ceil((cpu + gpu + 12) / slowest)));
  return frames * (cpu + gpu + 12) < warmup ? 1 : tabs;
}

/**
 * Tarayıcıyı kapatır. Bu noktada çıktı diske yazılmıştır; Chrome'un sekmeleri kibarca yıkması beklenmez
 * (çizilen kare başına ~40 ms tutuyor: 700 karelik bir filmde yarım dakika). Süreç ağacı doğrudan sonlandırılır,
 * puppeteer'ın kendi son çaresi gibi; geçici profil klasörünü puppeteer süreç çıkışında yine kendisi siler.
 */
async function closeBrowser(browser) {
  const proc = browser.process();
  if (proc?.pid && proc.exitCode === null && proc.signalCode === null) {
    const gone = new Promise((r) => proc.once('exit', r));
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      else process.kill(-proc.pid, 'SIGKILL'); // puppeteer Chrome'u kendi süreç grubunda başlatır
    } catch {
      try { proc.kill('SIGKILL'); } catch { /* süreç zaten gitmiş */ }
    }
    await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]);
  }
  await browser.close().catch(() => {});
}

/**
 * Kareler ffmpeg'e nasıl akacak: yerel bir TCP bağlantısı (varsayılan) ya da stdin borusu.
 * Çocuk sürecin stdin borusunun çekirdek tamponu küçüktür (macOS'ta 8 KB): 8 MB'lık bir kare binlerce küçük
 * yazmaya bölünür ve her biri ffmpeg'in okumasını bekler. TCP'de tampon megabaytlarla ölçülür.
 * ffmpeg ağ desteği olmadan derlenmişse ya da VITHREE_FEED=stdin verilmişse boru kullanılır.
 */
function ffmpegHasTcp() {
  if (process.env.VITHREE_FEED === 'stdin') return Promise.resolve(false);
  return new Promise((res) => execFile('ffmpeg', ['-hide_banner', '-protocols'], (err, stdout) => res(!err && /^\s*tcp\s*$/m.test(String(stdout).split('Output:')[0]))));
}

// vithree new <ad>: senaryo şablonundan yeni bir film (ya da --blank ile boş bir kompozisyon) oluşturur.
async function scaffold(name, opt) {
  const { mkdir, writeFile, access } = await import('node:fs/promises');
  if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) { console.error('Usage: vithree new <name>   (lowercase letters, digits and dashes)'); process.exit(1); }
  const dir = resolve(project, project === root ? 'src/compositions' : 'compositions', name), file = resolve(dir, 'index.js');
  if (await access(file).then(() => true, () => false)) { console.error(`✖ ${file} already exists`); process.exit(1); }
  const title = name.replace(/-/g, ' ').toUpperCase();
  const screenplay = `// ${name} — a film written as a screenplay. Edit the cast and the script, then:
//   npm run dev               preview
//   npm run render ${name}
import { film } from 'vithree/kit';

export default film({
  id: '${name}',
  set: 'meadow',                 // 'meadow' | 'night' | 'studio' | 'beach' | 'world'
  music: 'playful',              // 'playful' | 'gentle' | 'upbeat' | 'sad' | 'tense' | false
  cast: {
    mia: { kind: 'critter', color: '#ff9ec2', at: [-4, 0] },
    rob: { kind: 'robot', color: '#2ec4b6', at: [1.4, 0] },
  },
  // Each step lasts as long as its longest action (or \`for\` seconds). Actions in one step start together.
  script: [
    { shot: 'wide', title: '${title}', for: 2.4 },
    { shot: 'full:mia', mia: ['walk', { to: [-0.5, 0] }] },
    { shot: 'two', mia: ['look', 'rob'], rob: ['look', 'mia'], for: 0.5 },
    { mia: ['say', 'Hello there!'] },
    { shot: 'close:rob', rob: ['say', 'Hello! Nice to meet you.'] },
    { shot: 'wide', mia: 'cheer', rob: 'wave' },
  ],
});
`;
  const blank = `import * as THREE from 'three';
import { defineComposition, interpolate, spring, Easing } from 'vithree';

export default defineComposition({
  id: '${name}', width: 1920, height: 1080, fps: 30, durationInFrames: 150,

  setup({ renderer, width, height, fps }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#101428');
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.z = 6;
    const cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshNormalMaterial());
    scene.add(cube);

    return {
      // Pure function of the frame: no clocks, no Math.random(), no state between frames.
      render({ frame }) {
        cube.scale.setScalar(spring({ frame, fps, stiffness: 120, damping: 9 }));
        cube.rotation.y = interpolate(frame, [0, 150], [0, Math.PI * 2], { easing: Easing.inOutCubic });
        renderer.render(scene, camera);
      },
    };
  },
});
`;
  if (opt.template) {
    // Şablondan reklam / sosyal medya videosu: templates/<şablon>.json → films/<ad>.json
    const { readFile, readdir } = await import('node:fs/promises');
    const list = (await readdir(resolve(root, 'templates'))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    if (!list.includes(String(opt.template))) { console.error(`✖ Unknown template "${opt.template}". Available: ${list.join(', ')}`); process.exit(1); }
    const jf = resolve(project, 'films', `${name}.json`);
    if (await access(jf).then(() => true, () => false)) { console.error(`✖ ${jf} already exists`); process.exit(1); }
    await mkdir(resolve(project, 'films'), { recursive: true });
    const spec = JSON.parse(await readFile(resolve(root, 'templates', `${opt.template}.json`), 'utf8'));
    if (typeof opt.format === 'string') { delete spec.formats; spec.format = opt.format; }
    if (spec.$schema && project !== root) spec.$schema = '../node_modules/vithree/docs/promo.schema.json';
    await writeFile(jf, JSON.stringify(spec, null, 2) + '\n');
    console.log(`✔ films/${name}.json  (template: ${opt.template})\n\n  Edit the brand, product and text, then:\n  ${RUN} dev                 preview in the studio\n  ${RUN} render ${name}\n`);
    return;
  }
  if (opt.json) {
    // Kod yazmadan film: films/<ad>.json
    const jf = resolve(project, 'films', `${name}.json`);
    if (await access(jf).then(() => true, () => false)) { console.error(`✖ ${jf} already exists`); process.exit(1); }
    await mkdir(resolve(project, 'films'), { recursive: true });
    await writeFile(jf, JSON.stringify({
      $schema: project === root ? '../docs/screenplay.schema.json' : '../node_modules/vithree/docs/screenplay.schema.json', set: 'meadow', music: 'playful',
      cast: { mia: { kind: 'critter', color: '#ff9ec2', at: [-4, 0] }, rob: { kind: 'robot', color: '#2ec4b6', at: [1.4, 0] } },
      script: [
        { shot: 'wide', title, for: 2.4 },
        { shot: 'full:mia', mia: ['walk', { to: [-0.5, 0], then: 'rob' }] },
        { shot: 'two', mia: ['say', 'Hello there!'], rob: ['look', 'mia'] },
        { shot: 'close:rob', rob: ['say', 'Hello! Nice to meet you.'] },
        { shot: 'wide', mia: 'cheer', rob: 'wave' },
      ],
    }, null, 2) + '\n');
    console.log(`✔ films/${name}.json\n\n  ${RUN} dev                 preview in the studio\n  ${RUN} render ${name}\n`);
    return;
  }
  await mkdir(dir, { recursive: true });
  await writeFile(file, opt.blank ? blank : screenplay);
  console.log(`✔ ${project === root ? 'src/compositions' : 'compositions'}/${name}/index.js\n\n  ${RUN} dev                 preview in the studio\n  ${RUN} render ${name}\n`);
}

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const [cmd0, compId = 'showreel'] = pos;
  const cmd = 'help' in opt || 'h' in opt ? 'help' : cmd0; // --help hiçbir şey render etmez, kullanımı yazar
  if (cmd === 'new') return scaffold(pos[1], opt);
  if (cmd === 'tempo') {
    if (!pos[1]) { console.error('Usage: vithree tempo <audio file>'); process.exit(1); }
    const { tempo } = await import('./tempo.js');
    const r = tempo(resolve(process.cwd(), pos[1]));
    console.log(`${r.bpm} BPM · first beat at ${r.offset} s · ${r.duration} s analysed\n  "music": { "file": "${basename(pos[1])}", "bpm": ${Math.round(r.bpm * 100) / 100}, "offset": ${r.offset} }`);
    process.exit(0);
  }
  if (cmd === 'audio') {
    if (!pos[1]) { console.error('Usage: vithree audio <composition…> [--out "out/%s.wav"] [--stem music|voice|sfx|all] [--loudness -14|off] [--report [folder]]'); process.exit(1); }
    try { await audioCommand(pos.slice(1), opt, { root, project }); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'sheet') {
    // Kontak sayfası: filmin tamamı tek görselde. Küçük bir taslak render edilir, ffmpeg kareleri döşer.
    if (!pos[1]) { console.error('Usage: vithree sheet <composition> [--every 1] [--cols 6] [--width 480] [--out out/<id>-sheet.png]'); process.exit(1); }
    const every = Math.max(0.05, parseFloat(opt.every ?? 1)), cols = Math.max(1, parseInt(opt.cols ?? 6, 10)), width = Math.max(64, parseInt(opt.width ?? 480, 10));
    const out = resolve(process.cwd(), opt.out ?? `out/${pos[1]}-sheet.png`);
    const draft = resolve(tmpdir(), `vithree-sheet-${process.pid}.mp4`);
    mkdirSync(dirname(out), { recursive: true });
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'render', pos[1], '--scale', String(opt.scale ?? 0.25), '--out', draft], { stdio: ['ignore', 'ignore', 'inherit'], env: process.env });
    if (r.status !== 0) process.exit(r.status ?? 1);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', draft], { encoding: 'utf8' });
    const count = Math.max(1, Math.ceil(parseFloat(probe.stdout) / every)), rows = Math.ceil(count / cols);
    const f = spawnSync('ffmpeg', ['-y', '-v', 'error', '-i', draft, '-vf', `fps=1/${every},scale=${width}:-2,tile=${cols}x${rows}`, '-frames:v', '1', out], { stdio: 'inherit' });
    rmSync(draft, { force: true });
    if (f.status !== 0) process.exit(f.status ?? 1);
    console.log(`✔ ${out}  (${count} frames, one every ${every} s, ${cols} per row)`);
    process.exit(0);
  }
  if (cmd === 'info') {
    if (!pos[1]) { console.error('Usage: vithree info <composition>'); process.exit(1); }
    // Kompozisyonu tarayıcıda derleyip süresini ve (senaryoysa adım adım, reklamsa sahne sahne) zaman çizelgesini yazar.
    const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
    await server.listen();
    const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true });
    let info;
    try {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.1`);
      info = await page.evaluate(async (id) => {
        const { compositions } = await import('/src/compositions/index.js');
        const c = compositions[id];
        if (!c) return { missing: Object.keys(compositions) };
        const out = { id: c.id, width: c.width, height: c.height, fps: c.fps, frames: c.durationInFrames, bpm: c.bpm ?? null, steps: c.screenplay?.steps ?? null, scenes: c.screenplay?.scenes.length ?? 0, voices: c.screenplay?.voices ?? null };
        if (c.promo) {
          // Reklam: her sahnenin türü, zamanı, etkin olduğu kareler ve ekrandaki ana yazısı. Son sahne kapanışa kadar ekranda kalır.
          const one = (v) => [].concat(v ?? []).filter((x) => x != null && x !== '').join(' / ');
          const what = (b) => (b.type === 'text' ? one(b.lines) : b.type === 'stat' ? [b.value, b.label].filter(Boolean).join(' · ') : b.type === 'quote' ? `“${b.quote ?? ''}”${b.author ? ` — ${b.author}` : ''}`
            : b.type === 'countdown' ? [b.values.join(' · '), b.label].filter(Boolean).join('  ') : b.type === 'compare' ? `${one(b.before.title) || one(b.before.label) || 'before'} → ${one(b.after.title) || one(b.after.label) || 'after'}`
            : one(b.title) || one(b.callout) || one(b.body) || one(b.tagline) || one(b.button)) || '';
          const B = c.promo.blocks, first = (t) => Math.ceil(t * c.fps - 1e-6);
          out.promo = { scenes: B.map((b, i) => ({ index: i + 1, type: b.type, t: b.t0, t1: b.t1, frames: [first(b.t0), i === B.length - 1 ? c.durationInFrames - 1 : first(b.t1) - 1], label: String(what(b)) })) };
        }
        return out;
      }, pos[1]);
    } finally { await browser.close(); await server.close(); }
    if (info.missing) { console.error(`✖ No such composition: ${pos[1]} (available: ${info.missing.join(', ')})`); process.exit(1); }
    if (opt.json) { console.log(JSON.stringify(info, null, 2)); process.exit(0); }
    console.log(`${info.id}: ${info.width}×${info.height} @ ${info.fps} fps · ${info.frames} frames · ${(info.frames / info.fps).toFixed(2)} s${info.bpm ? ` · ${info.bpm} BPM` : ''}`);
    if (info.steps) {
      console.log(`\n  step   time      frames       shot                what`);
      for (const st of info.steps) {
        const f0 = Math.ceil(st.t * info.fps - 1e-6), f1 = Math.ceil(st.t1 * info.fps - 1e-6) - 1; // adımın gerçekten etkin olduğu ilk ve son kare (stüdyoyla aynı)
        const tag = info.scenes > 1 ? `${st.scene}.${st.index}` : String(st.index);
        console.log(`  ${tag.padEnd(5)}  ${st.t.toFixed(2).padStart(6)} s  ${`${f0}–${f1}`.padEnd(11)}  ${(st.shot ?? '').padEnd(18)}  ${st.label}`);
      }
      console.log(`\n  A good still per step is the middle of its frame range.`);
    }
    for (const n of voiceNotes(info.voices)) console.log(`\n  ⚠ ${n}`);
    if (info.promo) {
      console.log(`\n  scene  time      frames       type        what`);
      for (const sc of info.promo.scenes) console.log(`  ${String(sc.index).padEnd(5)}  ${sc.t.toFixed(2).padStart(6)} s  ${sc.frames.join('–').padEnd(11)}  ${sc.type.padEnd(10)}  ${sc.label.length > 60 ? sc.label.slice(0, 59) + '…' : sc.label}`);
      console.log(`\n  A good still per scene is the middle of its frame range.`);
    }
    process.exit(0);
  }
  if (cmd === 'voice') {
    const importing = pos[1] === 'import' && (pos[2] || opt.film), film = importing ? opt.film : pos[1];
    if (!film || film === true || (importing && !pos[2])) { console.error('Usage: vithree voice <film> [--provider elevenlabs|say] [--only e1,pip-3] [--force] [--list]\n       vithree voice import <folder> --film <film> [--only e1,pip-3]'); process.exit(1); }
    const { voice, importVoices } = await import('./voice.js');
    // Senaryoyu tarayıcıda derleyip replikleri okur (filmler tarayıcı modülleridir).
    const readScreenplay = (id) => withPage(root, (page) => page.evaluate(async (id) => {
      const { compositions } = await import('/src/compositions/index.js');
      const sp = compositions[id]?.screenplay;
      if (!sp) return null;
      const actors = new Map(), lines = sp.voices.lines;
      for (const C of sp.scenes) for (const n of C.names) if (!actors.has(n)) actors.set(n, { name: n, kind: C.actors[n].spec.kind, voice: C.actors[n].spec.voice ?? null });
      // Anlatıcı da bir sestir: replikleri "narrator" adıyla kaydedilir.
      if (lines.some((l) => l.speaker === 'narrator')) actors.set('narrator', { name: 'narrator', kind: 'narrator', voice: sp.narrator ?? null });
      return { actors: [...actors.values()], lines };
    }, id));
    try { if (importing) await importVoices({ root: project, folder: pos[2], id: film, opt, readScreenplay }); else await voice({ root: project, id: film, opt, readScreenplay }); } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
    process.exit(0);
  }
  if (cmd === 'dev') { // stüdyo: tarayıcıda önizleme
    const server = await createServer({ root, server: { open: opt.open !== 'false' } });
    await server.listen();
    server.printUrls();
    await new Promise(() => {});
  }
  if (!['render', 'still', 'lint'].includes(cmd)) {
    console.log('Usage:\n  vithree dev                           preview in the studio\n  vithree new <name> [--json | --template <t>]\n  vithree info <composition> [--json]   length and the timeline: step by step for screenplays, scene by scene for ads\n  vithree tempo <audio file>   measure BPM and the first beat of a track\n  vithree voice <film> [--provider elevenlabs|say] [--only e1,pip-3] [--force] [--list]  record the dialogue with a TTS voice\n  vithree voice import <folder> --film <film>   use recordings made elsewhere: files named after line ids, or an index.json\n  vithree new <name> [--template product-launch|reel|app-promo|sale|testimonial|event|countdown|before-after|logo-sting|carousel|feature-tour|unboxing|comparison|price-drop|premium] [--format wide|square|portrait|reel]\n  vithree new <name> [--json|--blank]  create a film: screenplay in JS (default), in JSON, or a blank composition\n  vithree render <composition> [--out f.mp4] [--scale 1] [--concurrency 4] [--frames a-b] [--crf 19] [--preset medium] [--debug]\n      --scale 0.5 is a quick draft · --debug prints where the time went\n      VITHREE_GL=software renders without a GPU · VITHREE_FEED=stdin pipes frames to ffmpeg through stdin instead of a local TCP socket\n  vithree render <composition> --splice [out/f.mp4] --frames a-b[,c-d]   render only those frames again and put them into the existing file; the rest is copied, not re-encoded\n  vithree render <composition> --changed   find the frames that look different from the last --changed render and replace only those\n  vithree still <composition> --frame N [--out f.png] [--scale 1]\n  vithree lint <composition…> [--json] [--every 1] [--strict]   look for blown-out or dark pictures, hidden or cropped faces, unreadable text, cut lines and dead air\n  vithree sheet <composition> [--every 1] [--cols 6]   the whole film in one image: a contact sheet, one frame per second\n  vithree audio <composition…> [--out "out/%s.wav"] [--stem music|voice|sfx|all] [--loudness -14|off]   the soundtrack alone, as it goes into the mp4\n  vithree audio <composition…> --report [folder]   measure it: loudness, balance, stereo, and every spoken line against the music under it');
    process.exit(cmd && cmd !== 'help' ? 1 : 0);
  }
  if (cmd === 'lint' && !pos[1]) { console.error('Usage: vithree lint <composition…> [--json] [--every 1] [--scale 0.5] [--strict]'); process.exit(1); }
  if (opt.splice && !opt.frames) { console.error('Usage: vithree render <composition> --splice [out/f.mp4] --frames a-b   (--changed finds the frames by itself)'); process.exit(1); }
  const scale = parseFloat(opt.scale ?? (cmd === 'lint' ? 0.5 : 1));
  let sink = null, audioPath = null;
  const tStart = Date.now();
  const tcpFeed = cmd === 'render' ? ffmpegHasTcp() : null; // sekmeler ısınırken sorulur

  const server = await createServer({
    root,
    logLevel: 'error',
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  });
  await server.listen();
  const { port } = server.httpServer.address();

  // Kareler WebSocket ile gelir: önce metin başlık ("frame 120" / "audio"), ardından ikili gövde. Kare numaralarını CLI dağıtır: hazır
  // olan sekme ("ready") IN_FLIGHT kare alır, gönderdiği her kare sıraya girince bir yenisini. Böylece sekmeler ısındıkça işe katılır,
  // hızlı olan çok çizer, ffmpeg yetişemezse hepsi bekler.
  const IN_FLIGHT = 3;
  let job = null; // { grant(ws), done(stats) }: o an çizilen kare aralığı
  const receiver = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 1 << 30 });
  await new Promise((r) => receiver.once('listening', r));
  receiver.on('connection', (ws) => {
    let head = null;
    ws.on('message', async (data, isBinary) => {
      if (!isBinary) {
        head = data.toString().split(' ');
        if (head[0] === 'done') job?.done(JSON.parse(head.slice(1).join(' ')));
        else if (head[0] === 'ready') for (let n = 0; n < IN_FLIGHT; n++) job?.grant(ws);
        return;
      }
      if (head[0] === 'frame') { await sink.push(+head[1], data); job?.grant(ws); return; }
      audioPath = resolve(tmpdir(), `vithree-${process.pid}.wav`);
      writeFileSync(audioPath, data);
      ws.send('ok');
    });
  });
  const sinkUrl = `ws://127.0.0.1:${receiver.address().port}`;
  const urlOf = (id, size, shared) => `http://127.0.0.1:${port}/render.html?comp=${id}&scale=${size}&sink=${encodeURIComponent(sinkUrl)}${shared ? '&audio=shared' : ''}`;

  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    protocolTimeout: 0, // uzun render'larda evaluate çağrısı dakikalarca sürer
    args: [
      '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl',
      // GPU'suz makinelerde (CI, sunucu) yazılımsal GL: VITHREE_GL=software
      ...(softwareGL() ? SOFTWARE_GL_ARGS
        : process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=default']),
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio',
    ],
  });

  const openPage = async ({ id = compId, size = scale, shared = false } = {}) => { // shared: sesi, onu üretmiş olan açık sekmeden al
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('\n[page error]', e.message));
    page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.error(`\n[browser ${m.type()}]`, m.text()));
    await page.goto(urlOf(id, size, shared), { waitUntil: 'load' });
    const info = await page.evaluate(() => window.__vithree.ready);
    return { page, info };
  };

  try {
    if (cmd === 'still') {
      // --frame 120  ya da  --frame 0,60,120 (çoklu karede --out içinde %d kullanın)
      const frames = String(opt.frame ?? 0).split(',').map((f) => parseInt(f, 10));
      const { page } = await openPage();
      for (const frame of frames) {
        const out = resolve(project, (opt.out ?? `out/${compId}-%d.png`).replace('%d', frame));
        mkdirSync(dirname(out), { recursive: true });
        const dataUrl = await page.evaluate((f) => window.__vithree.still(f), frame);
        writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
        console.log(out);
        const warn = stillWarning(await page.evaluate((f) => window.__vithree.stillExposure(f), frame));
        if (warn) console.log(`  ⚠ ${warn}`);
      }
      return;
    }

    if (cmd === 'lint') {
      // Denetim: örnek kareler küçük çizilir ve ölçülür (bkz. lint.js). Hata varsa çıkış kodu 1; --strict uyarıları da hata sayar.
      const done = [];
      let broken = false;
      for (const id of pos.slice(1)) {
        const tty = !opt.json && process.stdout.isTTY;
        try {
          const { page } = await openPage({ id });
          const res = await lintPage(page, { every: Math.max(0.1, parseFloat(opt.every ?? 1)), onProgress: (n, of) => tty && process.stdout.write(`\r  ${id}: ${n}/${of} frames `) });
          await page.close();
          if (opt.samples) for (const s of res.samples) delete s.sig; else delete res.samples; // --samples: her karenin bütün ölçümleri de yazılır
          done.push(res);
          if (!opt.json) console.log(`${tty ? '\r\x1b[K' : ''}${report(res)}`);
        } catch (e) { broken = true; const message = e.message.split('\n')[0]; done.push({ id, error: message }); if (!opt.json) console.error(`✖ ${id}: ${message}`); }
      }
      if (opt.json) console.log(JSON.stringify(pos.length > 2 ? done : done[0], null, 2));
      if (broken || done.some((d) => d.errors || (opt.strict && d.warnings))) process.exitCode = 1;
      return;
    }

    const t0 = Date.now();
    let concurrency = Math.max(1, parseInt(opt.concurrency ?? 4, 10)), keep = null; // keep: sesi üretmiş olan küçük sekme
    // Yalnız değişen kısım: --splice (aralık elle verilir) ya da --changed (aralık parmak izinden bulunur). Bkz. splice.js.
    const patchFile = opt.splice ? resolve(project, opt.splice === true ? `out/${compId}.mp4` : opt.splice) : opt.changed ? resolve(project, opt.out ?? `out/${compId}.mp4`) : null;
    let patch = null, prints = null; // patch: { ranges, video, audio: 'new' | 'keep' }
    if (patchFile && opt.splice) patch = { ranges: String(opt.frames).split(',').map((r) => { const [a, b = a] = r.split('-').map(Number); return [a, b]; }), video: probeVideo(patchFile), audio: opt.audio === 'keep' ? 'keep' : 'new' };
    if (opt.changed) {
      process.stdout.write('▸ comparing with the last render…');
      const small = [await openPage({ size: FINGERPRINT_SCALE })], I = small[0].info;
      if (!I.serial) small.push(...await Promise.all(Array.from({ length: concurrency - 1 }, () => openPage({ size: FINGERPRINT_SCALE, shared: true }))));
      const parts = await Promise.all(small.map(({ page }, k) => page.evaluate((a) => window.__vithree.fingerprint(a), { first: 0, last: I.durationInFrames - 1, step: small.length, offset: k })));
      const frames = []; for (const p of parts) for (const [f, h] of p) frames[f] = h;
      prints = { scale, crf: String(opt.crf ?? 19), preset: opt.preset ?? 'medium', loudness: String(opt.loudness ?? -14), audio: await small[0].page.evaluate(() => window.__vithree.audioPrint()), frames };
      const old = readSidecar(patchFile), alike = old && ['scale', 'crf', 'preset', 'loudness'].every((k) => old[k] === prints[k]);
      if (alike && old.frames.length === frames.length) {
        const diff = frames.flatMap((h, f) => (h === old.frames[f] ? [] : [f])), sound = sameSound(old.audio, prints.audio) ? 'keep' : 'new';
        console.log(` ${diff.length} of ${frames.length} frames changed${sound === 'new' ? ', and the sound' : ''}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
        if (!diff.length && sound === 'keep') { console.log(`✔ ${patchFile} is up to date`); return; }
        patch = { ranges: toRanges(diff, Math.round(I.fps / 2)), video: probeVideo(patchFile), audio: sound };
      } else console.log(` ${!old ? 'nothing to compare with' : !alike ? 'made with other settings' : `the length changed (${old.frames.length} → ${frames.length} frames)`}: rendering the whole film`);
      for (const { page } of small.slice(1)) await page.close();
      if (I.serial) await small[0].page.close(); else keep = small[0].page;
    }
    process.stdout.write('▸ warming up (shader compilation + audio synthesis)…');
    // puppeteer her sekmede DevTools'un Network alanını açar; açıkken Chrome, giden her WebSocket iletisini
    // (yani her kareyi, base64 olarak) DevTools bağlantısından Node'a da yollar. Sayfa yüklendikten sonra bu
    // bildirimler gereksizdir; kapatınca tam boyutta render hızı ölçümlerde 1,6 katına çıktı. _client() puppeteer'ın
    // iç arayüzüdür: bulunamazsa render yine çalışır, yalnızca yavaş yoldan (--debug hangisi olduğunu yazar).
    let quiet = true;
    const openWorker = async (shared) => {
      const w = await openPage({ shared });
      await Promise.resolve().then(() => w.page._client().send('Network.disable')).catch(() => { quiet = false; });
      return w;
    };
    // İlk sekme sesi üretir ve hemen çizmeye başlar; ötekiler o çizerken ısınır, sesi ondan alır ve hazır oldukça katılır.
    const workers = [await openWorker(!!keep)];
    await keep?.close();
    const tReady = Date.now();
    const info = workers[0].info;
    // Bir karenin maliyeti filmin iki yerinde ölçülür; sekme sayısı buna göre seçilir (--concurrency verilmişse o kadar).
    const range = opt.frames && !patch ? String(opt.frames).split('-').map(Number) : [0, info.durationInFrames - 1];
    const cost = await workers[0].page.evaluate((f) => window.__vithree.measure(f), [0.35, 0.7].map((u) => Math.round(range[0] + ((range[1] ?? range[0]) - range[0]) * u)));
    if (patch) {
      const N = info.durationInFrames;
      checkSpliceable(patchFile, patch.video, info);
      for (const [a, b] of patch.ranges) if (!(a >= 0 && b >= a && b < N)) throw new Error(`--frames ${opt.frames}: frames go from 0 to ${N - 1}`);
      patch.ranges = toKeyframes(patch.ranges, patch.video.keys, N);
      if (patch.audio === 'new' && (!info.hasAudio || !patch.video.hasAudio)) patch.audio = patch.video.hasAudio ? 'keep' : null; // sesi olmayan kompozisyona sonradan eklenen ses korunur
    }
    const [first, last] = opt.frames ? String(opt.frames).split('-').map(Number) : [0, info.durationInFrames - 1];
    const total = patch ? patch.ranges.reduce((n, [a, b]) => n + b - a + 1, 0) : last - first + 1;
    const out = resolve(project, opt.out ?? patchFile ?? `out/${compId}.mp4`);
    mkdirSync(dirname(out), { recursive: true });
    if (opt.debug) console.log(` one frame: ${cost.cpu.toFixed(1)} ms of JavaScript and draw calls, ${cost.gpu.toFixed(1)} ms of GPU`);
    console.log(` done\n▸ ${info.id}: ${info.width}×${info.height} @ ${info.fps}fps, ${total}${patch ? ` of ${info.durationInFrames}` : ''} frames · GPU: ${info.gpu}`);
    if (patch) console.log(`▸ replacing ${patch.ranges.length ? `frames ${patch.ranges.map((r) => r.join('–')).join(', ')} (widened to the nearest keyframes)` : 'the sound'}; the rest is copied`);

    // Video klibi kullanan kompozisyonlar (loadClip) yalnızca öndeki sekmede kare çözebilir: tek sekmeyle render edilir.
    concurrency = info.serial ? 1 : opt.concurrency ? concurrency : tabsFor(cost, total, tReady - t0);
    let finished = false, late = null, startOn = null; // startOn(sekme): süren işe katar
    for (let n = 1; n < concurrency; n++) openWorker(info.hasAudio).then((w) => { workers.push(w); startOn?.(w); }, (e) => { if (!finished) late?.(e); });

    const withAudio = patch ? patch.audio === 'new' : info.hasAudio && !opt.frames && opt.audio !== 'false';
    if (withAudio) await workers[0].page.evaluate(() => window.__vithree.sendAudio());
    for (const n of voiceNotes(info.voices)) console.log(`  ⚠ ${n}`);

    // Ses yüksekliği: film ölçülür (EBU R128) ve yayın düzeyine getirilir; tepeler sınırlayıcıyla -1 dB'de tutulur.
    //   --loudness -14 (varsayılan, LUFS) · --loudness off
    const audioFilter = withAudio ? loudnessFilter(audioPath, opt) : [];

    /** Bir kare aralığını çizip `to` dosyasına kodlar. sound: ses de girsin mi; before: ilerleme çubuğunda daha önce biten kareler. */
    let tRender = null, tWorkers = tReady, tFrames = tReady, feedKind = 'stdin', blocked = 0;
    const encode = async ({ first, last, to, sound = false, before = 0 }) => {
      const feed = (await tcpFeed) ? createTcpServer() : null;
      if (feed) await new Promise((res, rej) => feed.once('error', rej).listen(0, '127.0.0.1', res));
      const ff = spawn(
        'ffmpeg',
        [
          '-y', '-loglevel', 'error',
          '-f', 'rawvideo', '-pix_fmt', cost.format, '-s', `${info.width}x${info.height}`, '-framerate', String(info.fps), '-i', feed ? `tcp://127.0.0.1:${feed.address().port}` : 'pipe:0',
          ...(sound ? ['-i', audioPath] : []),
          '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
          '-c:v', 'libx264', '-preset', opt.preset ?? 'medium', '-crf', String(opt.crf ?? 19), ...(prints ? ['-g', String(Math.round(info.fps * 2))] : []), // --changed: sık anahtar kare, sonraki eklemeler kısa kalsın
          '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
          ...(sound ? [...audioFilter, '-c:a', 'aac', '-b:a', '256k', '-shortest'] : []),
          '-movflags', '+faststart', to,
        ],
        { stdio: [feed ? 'ignore' : 'pipe', 'inherit', 'inherit'] },
      );
      const ffDone = new Promise((res, rej) => {
        ff.on('error', (e) => rej(new Error(`ffmpeg could not be started (${e.message})`)));
        ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exited with code ${c}`))));
      });
      ffDone.catch(() => {}); // hata, aşağıda beklendiği yerde ele alınır
      // TCP'de ffmpeg bağlanana kadar beklenir; bağlanamadan çıkarsa (ör. geçersiz --preset) hatası hemen görünür.
      const ffIn = feed ? await Promise.race([new Promise((res) => feed.once('connection', res)), ffDone.then(() => { throw new Error('ffmpeg exited before reading any frame'); })]) : ff.stdin;
      feed?.close(); // tek bağlantı yeter
      ffIn.on('error', () => {}); // ffmpeg erken çıkarsa yazma hatası değil, ffmpeg'in çıkış kodu bildirilir

      tRender ??= Date.now();
      sink = new OrderedSink(ffIn, first, concurrency * 3);
      sink.onProgress = (n) => {
        n += before;
        if (n % 10 && n !== total) return;
        const el = (Date.now() - t0) / 1000;
        const bar = '█'.repeat(Math.round((n / total) * 30)).padEnd(30, '░');
        process.stdout.write(`\r  ${bar} ${n}/${total} frames · ${(n / el).toFixed(1)} fps `);
      };

      // Bitiş, evaluate dönüşünden değil WebSocket'ten beklenir (arka plan sekmelerinde dönüş gecikebiliyor).
      const got = await new Promise((res, rej) => {
        const all = [], told = new Set(), last1 = last + 1;
        let next = first, busy = 0;
        job = {
          grant(ws) { if (next < last1) ws.send(`frame ${next++}`); else if (!told.has(ws)) { told.add(ws); ws.send('end'); } },
          done(s) { all.push(s); if (--busy === 0 && next >= last1) res(all); },
        };
        late = rej;
        startOn = ({ page }) => {
          if (next >= last1) return; // kare kalmadı: geç kalan sekmeye iş yok
          busy++;
          page.once('pageerror', (e) => rej(new Error(e.message)));
          page.evaluate(() => void window.__vithree.renderFrames().catch((e) => setTimeout(() => { throw e; }))).catch((e) => { if (!finished) rej(e); });
        };
        for (const w of workers) startOn(w);
        ffDone.then(() => rej(new Error('ffmpeg stopped before the last frame')), rej); // kareler biterken ffmpeg hâlâ çalışıyor olmalı
      });
      job = startOn = null;
      tWorkers = Date.now();
      await sink.chain;
      tFrames = Date.now();
      ffIn.end();
      await ffDone;
      feedKind = feed ? 'tcp' : 'stdin'; blocked += sink.blocked;
      return got;
    };
    let stats;
    try {
    if (patch) {
      const parts = [], made = [];
      try {
        for (const [i, [a, b]] of patch.ranges.entries()) {
          const file = `${out}.part${i}.mp4`;
          made.push(file);
          (stats ??= []).push(...await encode({ first: a, last: b, to: file, before: parts.reduce((n, p) => n + p.to - p.from + 1, 0) }));
          parts.push({ from: a, to: b, file });
        }
        spliceVideo({ file: patchFile, out, video: patch.video, parts, audio: patch.audio === 'new' ? { file: audioPath, filter: audioFilter } : patch.audio });
      } finally { for (const f of made) rmSync(f, { force: true }); }
    } else stats = await encode({ first, last, to: out, sound: withAudio });
    } finally { finished = true; }
    if (prints) writeSidecar(out, prints); else rmSync(sidecarOf(out), { force: true }); // eski parmak izi artık bu dosyanın değil
    if (opt.debug && stats?.length) {
      const s = (ms) => (ms / 1000).toFixed(1);
      console.log(`\n  setup: ${s(tReady - t0)} s · tabs: ${s(tWorkers - tReady)} s · frames: ${s(tFrames - t0)} s · ffmpeg close: ${s(Date.now() - tFrames)} s`);
      console.log(`  start-up (dev server + Chrome): ${s(t0 - tStart)} s · audio + loudness: ${s(tRender - tReady)} s · rendering: ${s(tWorkers - tRender)} s at ${(total / ((tWorkers - tRender) / 1000)).toFixed(1)} fps · encoder held the frame queue for ${s(blocked)} s (${feedKind} feed) · DevTools network events ${quiet ? 'off' : 'still on (slow path)'}`);
    }
    if (!stats?.length) { console.log(`✔ ${out}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`); return; } // yalnız ses değişti
    const sum = stats.reduce((a, s) => ({ draw: a.draw + s.draw, read: a.read + s.read, wait: a.wait + s.wait, frames: a.frames + s.frames }));
    const per = (v) => (v / sum.frames).toFixed(1);
    console.log(`\n✔ ${out}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    console.log(`  per frame avg: draw ${per(sum.draw)} ms · GPU wait+readback ${per(sum.read)} ms · waiting for the encoder ${per(sum.wait)} ms · ${stats.length} tab${stats.length > 1 ? 's' : ''}`);
  } finally {
    await closeBrowser(browser);
    await server.close().catch(() => {});
    for (const c of receiver.clients) c.terminate();
    receiver.close();
    if (audioPath) rmSync(audioPath, { force: true });
  }
}

main().then(() => process.exit()) // çıkış kodu: process.exitCode (lint) ya da 0
  .catch((e) => {
  console.error('\n✖', e.message);
  process.exit(1);
});
