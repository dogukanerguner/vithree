#!/usr/bin/env node
// Sınamaları başsız Chrome'da çalıştırır: npm test
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome bulunamadı. CHROME_PATH ayarlayın.');

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.25`);

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let failed = 0;
const check = (name, got, want) => {
  const ok = eq(got, want);
  if (!ok) failed++;
  console.log(`${ok ? '✔' : '✖'} ${name}${ok ? '' : `\n    beklenen ${JSON.stringify(want)}\n    gelen    ${JSON.stringify(got)}`}`);
};

const actor = await page.evaluate(async () => (await import('/tests/actor.test.js')).run());
check('actor: klipler okunur', actor.clips, ['Move', 'Rise']);
check('actor: kare 15 → 0,5 sn', actor.f15, [2.5, 0, 0]);
check('actor: döngü + geçiş ortası harmanı', actor.f75, [1.25, 1, 0]);
check('actor: döngüsüz klip son pozda kalır', actor.f120, [0, 4, 0]);
check('actor: geriye atlama aynı pozu verir', actor.f15again, actor.f15);

// Belirlenimcilik: aynı kare iki kez (arada başka kare çizilerek) aynı pikselleri vermeli.
const same = await page.evaluate(async () => {
  await window.__vithree.ready;
  const a = window.__vithree.still(40);
  window.__vithree.still(7);
  return a === window.__vithree.still(40);
});
check('render: aynı kare → aynı pikseller', same, true);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
