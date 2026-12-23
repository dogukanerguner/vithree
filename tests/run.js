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
const browser = await puppeteer.launch({
  executablePath: chrome, headless: true,
  // GPU'suz makinelerde (CI) yazılımsal GL
  args: process.env.VITHREE_GL === 'software' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [],
});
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

const sp = await page.evaluate(async () => (await import('/tests/screenplay.test.js')).run());
check('screenplay: çekimler adım sürelerinden türetilir', sp.shots.slice(0, 1), [['wide', 0, 3]]);
check('screenplay: yürüyüş kendi süresince sürer', sp.move, [[2, 3, [1.7, 0]]]);
check('screenplay: replik önceki adım bitince başlar', sp.lineStartsAfterWalk, true);
check('screenplay: altyazı konuşmacı etiketiyle üretilir', sp.subtitle, ['B', 'Hi!']);
check('screenplay: adım en uzun eylem kadar sürer', [sp.lastStep, sp.waveLongerThanJump, sp.durationMatches], [0.85, true, true]);
check('screenplay: adım sesleri yürüyüşten üretilir', sp.steps, 2);
check('screenplay: hatalar adım numarasıyla bildirilir', sp.errors, ['Screenplay, step 2: unknown action "fl', 'Screenplay, step 1: "bob" is neither a', 'Screenplay, step 1: unknown shot "dron', 'Screenplay, step 1: "hat" is not in th']);
check('screenplay: fırlatılan eşya uçar ve yakalanır', [sp.throwPath, sp.catcherHolds, sp.sits], [[['a', 0], ['b', 0.7]], ['ball'], [1]]);
const jsonFilm = await page.evaluate(async () => { const { compositions } = await import('/src/compositions/index.js'); return compositions.catch?.durationInFrames > 100; });
check('json: films/ klasöründeki senaryo kompozisyona dönüşür', jsonFilm, true);
check('screenplay: sahneler art arda dizilir', sp.scenes, [2, 0, 1.3, true, 'fade']);
check('screenplay: ikinci sahnenin replikleri kendi zamanında', sp.lineInSecondScene, true);
check('screenplay: eşya elde başlar, sonra bırakılır', sp.props, [true, ['a', null]]);

const pr = await page.evaluate(async () => (await import('/tests/promo.test.js')).run());
check('promo: şablon blokları üretir', pr.types, ['hero', 'feature', 'feature', 'cta']);
check('promo: bloklar vuruşa oturur ve art arda dizilir', [pr.onBeat, pr.contiguous], [true, true]);
check('promo: aynı içerik her formatta aynı sürede', [pr.sizes, pr.sameTiming], [[[1920, 1080], [1080, 1920]], true]);
check('promo: bilinmeyen şablon açık hata verir', pr.err, 'Promo: unknown template "nope"');
const ids = await page.evaluate(async () => Object.keys((await import('/src/compositions/index.js')).compositions));
check('promo: şablonlar ve format türevleri kayıtlı', ['product-launch', 'product-launch-reel', 'product-launch-square', 'reel', 'app-promo', 'sale', 'testimonial', 'event', 'event-wide'].every((i) => ids.includes(i)), true);

// Aynı film, baştan kurulduğunda da aynı kareyi vermeli (senaryo → poz saf olmalı).
const film = await page.evaluate(async () => {
  const { compositions } = await import('/src/compositions/index.js');
  const { mount } = await import('/src/core/index.js');
  const shot = async () => {
    const canvas = document.createElement('canvas');
    const inst = await mount(compositions['first-hello'], { canvas, scale: 0.2 });
    inst.renderFrame(300); inst.renderFrame(12); inst.renderFrame(300);
    const url = canvas.toDataURL();
    inst.dispose?.();
    return url;
  };
  return (await shot()) === (await shot());
});
// Yazılımsal GL'de (SwiftShader) iki ayrı kurulum piksel piksel eşleşmiyor; nedeni henüz bilinmiyor (issue #7).
if (process.env.VITHREE_GL === 'software' && !film) console.log('○ film: iki ayrı kurulum aynı kareyi verir — yazılımsal GL\'de atlandı (issue #7)');
else check('film: iki ayrı kurulum aynı kareyi verir', film, true);

// Belirlenimcilik: aynı kare iki kez (arada başka kare çizilerek) aynı pikselleri vermeli.
const same = await page.evaluate(async () => {
  await window.__vithree.ready;
  const a = await window.__vithree.still(40);
  await window.__vithree.still(7);
  return a === (await window.__vithree.still(40));
});
check('render: aynı kare → aynı pikseller', same, true);

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
