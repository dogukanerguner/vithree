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
const G = sp.gaze;
check('gaze: önce baş döner, sınırı aşan açıyı gövde alır', G.split, [[0, 0.3], [0.88, 0.62], [-0.88, -0.62], [0, 0.62], [-3.042, -0.2]]);
check('gaze: muhatap önceki/sonraki konuşmacı, en yakın oyuncu, açıkça verilen ya da kamera', [G.pick, G.soloToCamera], [['b', 'a', 'c', 'camera'], 'camera']);
check('gaze: konuşan muhatabına, dinleyen konuşana bakar', G.addressees, [true, true, true, true]);
check('gaze: aynı adımdaki açık look otomatik bakışı ezer', G.explicitWins, true);
check('gaze: gizli oyuncu dinlemez, sonradan gelen konuşmaya katılır', [G.hiddenNotListening, G.lateArrival], [true, true]);
check('gaze: dönüşler yumuşak, baş sınırı aşılmaz', G.smooth, [true, true]);
console.log('    en büyük kare-arası dönüş (rad, 60 kare/sn):', G.jump.map((x) => +x.toFixed(3)).join(' @ '));
check('gaze: kameraya konuşan kamera kayarken onu izler', G.camErr, [0, 0, 0]);
check('gaze: "gaze": false kapatır; poz saf', [G.off, G.pure], [true, true]);

const pr = await page.evaluate(async () => (await import('/tests/promo.test.js')).run());
check('promo: şablon blokları üretir', pr.types, ['hero', 'feature', 'feature', 'cta']);
check('promo: bloklar vuruşa oturur ve art arda dizilir', [pr.onBeat, pr.contiguous], [true, true]);
check('promo: aynı içerik her formatta aynı sürede', [pr.sizes, pr.sameTiming], [[[1920, 1080], [1080, 1920]], true]);
check('promo: bilinmeyen şablon açık hata verir', pr.err, 'Promo: unknown template "nope"');
check('promo: bilinmeyen müzik tarzı bilinenleri sayarak hata verir', pr.vocab.slice(0, 2), Array(2).fill('Promo: unknown music style "jazz" (known: playful, gentle, upbeat, sad, tense; or false for silence, or { "file": "<track in films/music/>" })'));
check('promo: eksik müzik dosyası, bilinmeyen şekil ailesi, yüzey ve format hata verir', pr.vocab.slice(2).map((m) => m.slice(0, 34)), ['Promo: films/music/no-such-track.m', 'Promo: unknown shape family "cubes', 'Promo: unknown shape finish "chrom', 'Promo: unknown format "tall" (know']);
check('promo: bilinen değerler ve tohum olarak yazı karakteri kabul edilir', pr.fine, ['', '', '', '', '', '']);
const ids = await page.evaluate(async () => Object.keys((await import('/src/compositions/index.js')).compositions));
check('promo: şablonlar ve format türevleri kayıtlı', ['product-launch', 'product-launch-reel', 'product-launch-square', 'reel', 'app-promo', 'sale', 'testimonial', 'event', 'event-wide'].every((i) => ids.includes(i)), true);

const pt = await page.evaluate(async () => (await import('/tests/patterns.test.js')).run());
check('desen: aileler dolu (41 üreteç, 87 hero, 16 geo, ikonlar, paletler)', pt.counts, [41, 87, 16, true, true]);
check('desen: her üreteç çizer; aynı tohum aynı pikseller, başka tohum başka desen', [pt.drawn, pt.same, pt.seedChanges], [true, true, true]);
check('desen: SVG ve ikon aileleri çizilir; sayı tohumu kararlı ve çeşitli', [pt.svgDrawn, pt.seedPick], [true, [true, true]]);
check('palet: ad, dizin ve renk dizisi çözülür', pt.palettes, ['chromotome:saami', true, 'wada:120', '#111111', true]);
check('design: tohum kararlı, tohumlar ayrışır, kadro sayısı kadar kıyafet', pt.design, [true, true, 5]);
check('design: film stüdyoyu odaya çevirir; elle verilen renk korunur', pt.filmDesign, ['studio', true, true, true, '#123456', true]);
check('karakter: tohum kararlı, tohumlar ayrışır, boy değişir', pt.variety, [true, true, true, true]);
check('dekor: dünya tohumu kararlı ve çeşitli; oda döşenir', pt.worlds, [true, true, true, true]);
check('design: kimlik sahneler arasında sabit, görünüm değişir', pt.identity, [true, true]);
check('yazı: ad ve tohum çözülür, bütün yazı karakterleri yüklenir', pt.type, ['400 100px "Bebas Neue"', true, true, true, true]);
check('promo: design tohumu kararlı; renk, şekil ailesi ve film üretir', pt.promoDesign, [true, 2, true, true]);
check('promo: countdown, before-after ve logo-sting blokları ve hataları', pt.templates, ['countdown,hero,cta', 3, 'compare,cta', 'logo', true, 'Promo, scene 1: "count" must b', 'Promo, scene 1: compare needs ']);
check('reklam: carousel ve feature-tour sahneleri; tek sayfalı carousel ve bilinmeyen marka hata verir; marka kiti yüklenir', pt.ads, ['slide,slide,cta', 'step,step,step,cta', 'Promo: carousel needs "i', 'Promo: brand kit "nope" ', true]);
check('karakter: bilinmeyen aksesuar ve şapka hata verir; oyuncu taşınamaz; yiyecek yenir', pt.extras, ['Character: unknown accessory', 'Character: unknown hat "fez"', 'Screenplay, step 1: a cannot', true]);
check('senaryo: eksik hug/throw, bilinmeyen ifade ve çekim türü adımıyla bildirilir', pt.guards, ['Screenplay, step 1: hug need', 'Screenplay, step 1: throw ne', 'Screenplay, step 1: unknown ', 'Screenplay, step 1: unknown ']);
check('hikâye: anlatım, kart, üç havlama; bilinmeyen sahne müziği ve efekt hata verir', pt.story, [1, true, 1, 3, true, 'Screenplay, step 1: un']);
check('hayvan: tohum kararlı, köpek kediden uzun, tasarım postu değiştirmez, bilinmeyen tür hata verir', pt.quad, [true, true, true, true, 'Character: unknown species']);
check('şehir: yerleşim tohumla kararlı ve çeşitli; şimşek zarfı saf', pt.city, [true, true, true, true, 0, true]);
check('orman: yerleşim tohumla kararlı, alan içinde, açıklıkta ağaç yok', pt.forest, [true, true, true, true, true, true]);
check('okyanus: dalga tablosu tohumlu, örnekleme saf, normal birim', pt.ocean, [true, true, true, true, true]);
check('set: hava dört türde zamana bağlı ve saf; bilinmeyen tür hata verir', pt.weather, [[true, true, true, true], 'Set: unknown weather "frog'], );
check('set: kumsal kurulur, deniz zamana bağlı ve saf', pt.beach, [true, true, true]);
check('eylem: clap üç ses verir, fall boş tarafa düşer, şemsiye ve tabela eşyadır', pt.acts, [3, 'right', true]);
check('desen: bilinmeyen adlar açık hata verir', pt.errors, ['Unknown pattern "nope" (', 'Unknown pattern "hero:no', 'Unknown palette "nope" (', 'Unknown icon "not-an-ico']);

// Aynı sayfada yeniden kurulum: ikinci kurulum ilkiyle aynı pikselleri vermeli (stüdyo kompozisyon değiştirirken
// sayfayı yenilemez). Taze bir sayfada yapılır: ilk tur sayfanın gerçekten ilk kurulumlarıdır; ikinci tur, araya başka
// filmler girdikten sonra onlarla karşılaştırılır. Kontur malzemesi önbelleği kurulumlar arasında paylaşılırken
// sayfadaki ilk kurulum sonrakilerden birkaç kenar pikselinde ayrışıyordu (issue #7).
const page2 = await browser.newPage();
await page2.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.25`);
const remount = await page2.evaluate(async () => {
  const { compositions } = await import('/src/compositions/index.js');
  const { mount } = await import('/src/core/index.js');
  // countdown: yazısı en yoğun reklam (dev rakamlar, başlık, düğme, kutu etiketi).
  const films = [['first-hello', [150, 300]], ['beach-day', [120, 500]], ['fetch', [250]], ['countdown', [45, 140, 250]]];
  const shots = async () => {
    const out = [];
    for (const [id, frames] of films) {
      const canvas = document.createElement('canvas');
      const inst = await mount(compositions[id], { canvas, scale: 0.25 });
      for (const f of frames) { await inst.prepareFrame(f); inst.renderFrame(f); out.push([`${id}:${f}`, canvas.toDataURL()]); }
      inst.dispose();
      inst.renderer.forceContextLoss();
    }
    return out;
  };
  const first = await shots(), second = await shots();
  return first.filter(([, url], i) => url !== second[i][1]).map(([name]) => name);
});
await page2.close();
check('film: aynı sayfada yeniden kurulum aynı pikselleri verir', remount, []);

// Reklam yazıları sayfa yüklemeleri arasında da aynı olmalı (issue #10): GPU hızlandırmalı 2B tuvalde yazı kenarları
// yüklemeden yüklemeye ±1 oynuyordu; promo() yazılarını yazılımsal çizer. Her tur taze bir sayfadır.
const loads = [];
for (let n = 0; n < 4; n++) {
  const p = await browser.newPage();
  await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=countdown&scale=0.5`);
  loads.push(await p.evaluate(async () => { await window.__vithree.ready; return [await window.__vithree.still(45), await window.__vithree.still(140), await window.__vithree.still(250)]; }));
  await p.close();
}
check('reklam: aynı kare her sayfa yüklemesinde aynı pikselleri verir', [45, 140, 250].filter((_, i) => loads.some((l) => l[i] !== loads[0][i])), []);

// Ses de saf olmalı: aynı grafik iki kez render edildiğinde örnekler bit bit aynı çıkar (sıralı toplama, bkz. core/audio.js).
const audioSame = await page.evaluate(async () => {
  const { compositions } = await import('/src/compositions/index.js');
  const { renderAudio } = await import('/src/core/index.js');
  const a = await renderAudio(compositions.catch), b = await renderAudio(compositions.catch);
  const x = a.buffer.getChannelData(0), y = b.buffer.getChannelData(0);
  let diff = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) diff++;
  return diff;
});
check('ses: aynı grafik → aynı örnekler', audioSame, 0);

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
