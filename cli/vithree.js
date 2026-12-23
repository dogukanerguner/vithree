#!/usr/bin/env node
// vithree CLI — başsız Chrome'da kareleri GPU ile çizer, ham pikselleri ffmpeg'e akıtır.
//
//   vithree render <kompozisyon> [--out out/x.mp4] [--scale 1] [--concurrency 4]
//                                [--frames 0-599] [--crf 19] [--preset medium]
//   vithree still  <kompozisyon> --frame 120 [--out out/x.png] [--scale 1]

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { WebSocketServer } from 'ws';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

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

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('Chrome bulunamadı. CHROME_PATH ortam değişkenini ayarlayın.');
  return found;
}

/** Kareler sırasız gelir (paralel sekmeler); ffmpeg'e sırayla yazılır, öne kaçan sekme bekletilir. */
class OrderedSink {
  constructor(stream, first, window) {
    Object.assign(this, { stream, next: first, window, pending: new Map(), waiting: [], written: 0 });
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
      if (!this.stream.write(buf)) await new Promise((r) => this.stream.once('drain', r));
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

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2));
  const [cmd, compId = 'showreel'] = pos;
  if (!['render', 'still'].includes(cmd)) {
    console.log('Kullanım:\n  vithree render <kompozisyon> [--out f.mp4] [--scale 1] [--concurrency 4] [--frames a-b] [--crf 19]\n  vithree still <kompozisyon> --frame N [--out f.png] [--scale 1]');
    process.exit(cmd ? 1 : 0);
  }
  const scale = parseFloat(opt.scale ?? 1);
  let sink = null, audioPath = null, onDone = null;

  const server = await createServer({
    root,
    logLevel: 'error',
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  });
  await server.listen();
  const { port } = server.httpServer.address();

  // Kareler WebSocket ile gelir: önce metin başlık ("frame 120" / "audio"), ardından ikili gövde.
  // Yanıt ("ok") kare sıraya alınınca döner; sekme bir sonraki kareyi ancak o zaman çizer.
  const receiver = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 1 << 30 });
  await new Promise((r) => receiver.once('listening', r));
  receiver.on('connection', (ws) => {
    let head = null;
    ws.on('message', async (data, isBinary) => {
      if (!isBinary) {
        head = data.toString().split(' ');
        if (head[0] === 'done') onDone?.(JSON.parse(head.slice(1).join(' ')));
        return;
      }
      if (head[0] === 'frame') await sink.push(+head[1], data);
      else {
        audioPath = resolve(tmpdir(), `vithree-${process.pid}.wav`);
        writeFileSync(audioPath, data);
      }
      ws.send('ok');
    });
  });
  const sinkUrl = `ws://127.0.0.1:${receiver.address().port}`;
  const url = `http://127.0.0.1:${port}/render.html?comp=${compId}&scale=${scale}&sink=${encodeURIComponent(sinkUrl)}`;

  const browser = await puppeteer.launch({
    executablePath: findChrome(),
    headless: true,
    protocolTimeout: 0, // uzun render'larda evaluate çağrısı dakikalarca sürer
    args: [
      '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl',
      ...(process.platform === 'darwin' ? ['--use-angle=metal'] : ['--use-angle=default']),
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--mute-audio',
    ],
  });

  const openPage = async () => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('\n[sayfa hatası]', e.message));
    page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.error(`\n[tarayıcı ${m.type()}]`, m.text()));
    await page.goto(url, { waitUntil: 'load' });
    const info = await page.evaluate(() => window.__vithree.ready);
    return { page, info };
  };

  try {
    if (cmd === 'still') {
      // --frame 120  ya da  --frame 0,60,120 (çoklu karede --out içinde %d kullanın)
      const frames = String(opt.frame ?? 0).split(',').map((f) => parseInt(f, 10));
      const { page } = await openPage();
      for (const frame of frames) {
        const out = resolve(root, (opt.out ?? `out/${compId}-%d.png`).replace('%d', frame));
        mkdirSync(dirname(out), { recursive: true });
        const dataUrl = await page.evaluate((f) => window.__vithree.still(f), frame);
        writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
        console.log(out);
      }
      return;
    }

    const t0 = Date.now();
    const concurrency = Math.max(1, parseInt(opt.concurrency ?? 4, 10));
    process.stdout.write(`▸ ${concurrency} sekme hazırlanıyor (shader derleme + ses sentezi)…`);
    const workers = await Promise.all(Array.from({ length: concurrency }, openPage));
    const tReady = Date.now();
    const info = workers[0].info;
    const [first, last] = opt.frames ? String(opt.frames).split('-').map(Number) : [0, info.durationInFrames - 1];
    const total = last - first + 1;
    const out = resolve(root, opt.out ?? `out/${compId}.mp4`);
    mkdirSync(dirname(out), { recursive: true });
    console.log(` tamam\n▸ ${info.id}: ${info.width}×${info.height} @ ${info.fps}fps, ${total} kare · GPU: ${info.gpu}`);

    const withAudio = info.hasAudio && !opt.frames && opt.audio !== 'false';
    if (withAudio) await workers[0].page.evaluate(() => window.__vithree.sendAudio());

    const ff = spawn(
      'ffmpeg',
      [
        '-y', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${info.width}x${info.height}`, '-framerate', String(info.fps), '-i', 'pipe:0',
        ...(withAudio ? ['-i', audioPath] : []),
        '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-preset', opt.preset ?? 'medium', '-crf', String(opt.crf ?? 19),
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
        ...(withAudio ? ['-c:a', 'aac', '-b:a', '256k', '-shortest'] : []),
        '-movflags', '+faststart', out,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const ffDone = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg çıkış kodu ${c}`)))));

    sink = new OrderedSink(ff.stdin, first, concurrency * 3);
    sink.onProgress = (n) => {
      if (n % 10 && n !== total) return;
      const el = (Date.now() - t0) / 1000;
      const bar = '█'.repeat(Math.round((n / total) * 30)).padEnd(30, '░');
      process.stdout.write(`\r  ${bar} ${n}/${total} kare · ${(n / el).toFixed(1)} kare/sn `);
    };

    // Bitiş, evaluate dönüşünden değil WebSocket'ten beklenir (arka plan sekmelerinde dönüş gecikebiliyor).
    const stats = await new Promise((res, rej) => {
      const got = [];
      onDone = (s) => got.push(s) === concurrency && res(got);
      for (const [k, { page }] of workers.entries())
        page.evaluate((a) => void window.__vithree.renderFrames(a), { first, last, step: concurrency, offset: k }).catch(rej);
      for (const { page } of workers) page.on('pageerror', (e) => rej(new Error(e.message)));
    });
    const tWorkers = Date.now();
    await sink.chain;
    const tFrames = Date.now();
    ff.stdin.end();
    await ffDone;
    if (opt.debug) console.log(`\n  hazırlık: ${((tReady - t0) / 1000).toFixed(1)} sn · sekmeler: ${((tWorkers - tReady) / 1000).toFixed(1)} sn · kareler: ${((tFrames - t0) / 1000).toFixed(1)} sn · ffmpeg kapanış: ${((Date.now() - tFrames) / 1000).toFixed(1)} sn`);
    const sum = stats.reduce((a, s) => ({ draw: a.draw + s.draw, read: a.read + s.read, send: a.send + s.send, frames: a.frames + s.frames }));
    const per = (v) => (v / sum.frames).toFixed(1);
    console.log(`\n✔ ${out}  (${((Date.now() - t0) / 1000).toFixed(1)} sn)`);
    console.log(`  kare başına ort.: çizim ${per(sum.draw)} ms · GPU bekleme+okuma ${per(sum.read)} ms · aktarım+kodlama ${per(sum.send)} ms`);
  } finally {
    await browser.close().catch(() => {});
    await server.close().catch(() => {});
    for (const c of receiver.clients) c.terminate();
    receiver.close();
    if (audioPath) rmSync(audioPath, { force: true });
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('\n✖', e.message);
  process.exit(1);
});
