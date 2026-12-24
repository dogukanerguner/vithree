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
check('promo: bilinmeyen müzik tarzı bilinenleri sayarak hata verir', pr.vocab.slice(0, 2), Array(2).fill('Promo: unknown music style "jazz" (known: playful, gentle, upbeat, sad, tense, cinematic, lofi, corporate, electronic; or false for silence, or { "file": "<track in films/music/>" })'));
check('promo: eksik müzik dosyası, bilinmeyen şekil ailesi, yüzey ve format hata verir', pr.vocab.slice(2).map((m) => m.slice(0, 34)), ['Promo: films/music/no-such-track.m', 'Promo: unknown shape family "cubes', 'Promo: unknown shape finish "chrom', 'Promo: unknown format "tall" (know']);
check('promo: bilinen değerler ve tohum olarak yazı karakteri kabul edilir', pr.fine, ['', '', '', '', '', '']);
const N = pr.news;
check('reklam: unboxing, comparison ve price-drop sahneleri; her formatta derlenir', [N.types, N.formats], [['unbox,feature,feature,cta', 'versus,cta', 'price,cta'], true]);
check('reklam: kutu vuruşta açılır; etiketli özellik ürünü gösterir', N.unbox, [true, true, [0.5, 0.3], '01']);
check('reklam: karşılaştırma satırları varsayılanlarla dolar, adlar ve zamanlama vuruşta', N.versus, [[[true, false], ['5 min', '5 days'], [true, true]], 'X', 'Others Inc', true, true, true]);
check('reklam: fiyat rozeti iki fiyattan hesaplanır; çizgi, dönüş ve oturma vuruşta ve sırayla', N.price, ['-23%', true, true, '-25%', null, 'SAVE 4']);
check('reklam: yeni sahnelerin hataları sahne (ve satır) numarasıyla bildirilir', N.errors, ['Promo, scene 1: unbox needs a "product" to take out of the b', 'Promo, scene 1: "box" must be an object ', 'Promo: comparison needs "rows": a list o', 'Promo, scene 1, row 2: a row needs a "label", ', 'Promo, scene 1, row 2: "them" must be true, fa', 'Promo, scene 1: price needs "was" and "now",', 'Promo, scene 1: "timer" must be a clock ', 'Promo, scene 1: a "callout" points at the product,', 'Promo, scene 1: "at" must be [x, y] on t', 'Promo, scene 2: unknown type "boom" (k']);
check('reklam: bilinmeyen brand.pattern, eksik logo ve karşılaştırma görseli derlemede hata verir', N.late, ['Promo: unknown brand.pattern "nope" (known: dots, ri', true, 'Promo: unknown brand.pattern "hero:nope" (kn', 'Promo: unknown pattern family "weave" ', 'Promo: unknown icon "not-an-icon" in', 'Promo: brand.pattern must be a pattern', 'Promo, brand: films/assets/no-logo.svg not found', 'Promo: "brand" must be an obje', 'Promo, scene 1: films/assets/nope-a.png not found']);
check('reklam: model adresi, olmayan ekran numarası ve geçersiz renkler derlemede hata verir', N.late2, ['Promo, product: a "model" product needs "url": the a', 'Promo, scene 2: "screen" is 5, but the phone has 2 screens (0 to 1; the first is 0)', 'Promo, scene 1: "screen" is 1.5, but the phone has 1 screen (o', 'Promo, brand: "colors.accent" must be a colour like "#ffd23f", got "yelow"', 'Promo, brand: "colors.bg" must be a colo', 'Promo, brand: "colors.bg" must be one co', 'Promo, product: "color" must be a colour lik', 'Promo, scene 1: "box.lid" must be a colour l', 'Promo, product, screen 1: "bg" must be a col']);
check('reklam: şablonun verdiği ekran numarası sığdırılır; CSS renk adları ve model adresi kabul edilir', N.late2Fine, ['', '0,1,1,1,0', '', '', '', '']);
check('reklam: bilinen desenler, tohum, false ve marka kiti kabul edilir', N.patternsFine, ['', '', '', '', '', '']);
const SG = pr.stage;
check('reklam: premium ışık sahnesinde açılış, kahraman, makro, özellik, sıçrama ve çağrı üretir; her formatta aynı sürede', [SG.types, SG.formats], ['reveal,hero,detail,detail,feature,splash,cta', true]);
check('reklam: sahne blokları ve damlanın düşüşü vuruşta; makro çekim yerini ve odağın başladığı yeri taşır', SG.timing, [true, true, true, 'cap', 'glass']);
check('reklam: "stage" seçenekleri, sahnede bilinen sahneler ve gerçek malzemeli ürünler kabul edilir', SG.fine, ['', '', '', '', '']);
check('reklam: ışık sahnesinin hataları sahne numarasıyla ve bilinenlerin listesiyle bildirilir', SG.errors, ['Promo, stage: unknown rig "softbx" (know', 'Promo, stage: unknown floor "ice" (known', 'Promo, stage: unknown option "lights" (known', 'Promo, scene 1: the stage needs a "product" ', 'Promo, scene 3: unknown part "lid" on a perfume (known: cap, label, liquid, glass, top, middle, ', 'Promo, scene 3: detail needs "',
  'Promo, scene 2: a "versus" scene cannot be shot on the sta', 'Promo, scene 2: a "splash" scene is shot on the st', 'Promo, scene 1: "at": "cap" names a plac', 'Promo, product: "cap" must be ', 'Promo, product: "ice" must be ', 'Promo, product: "fill" must be']);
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

// Stüdyonun doğrudan düzenleme mantığı (src/studio/edits.js, json-tools.js): saf fonksiyonlar, DOM yok.
const sd = await page.evaluate(async () => (await import('/tests/studio.test.js')).run());
check('stüdyo: setProp var olan değeri yerinde değiştirir, yoksa nesnenin yazımıyla ekler', sd.setProp, [[11], '    { "shot": "wide", "title": "HI", "for": 3.5 },', '    { "b": "wave", "for": 1.2 },', '    "c": {|      "kind": "kid",|      "at": [1, 2]|    },', '{ "x": { "at": [0, 0] } }', '    {   "b": ["say", "Bye."], "gap": 0.25   }']);
check('stüdyo: moveItemTo öğeyi taşır, ayraçları ve geri kalan metni korur', sd.move, [[0, 2, 3, 4, 1], [4, 0, 1, 2, 3], [12, 13, 14, 15], '{ "a": ["say",', '{   "b": [', '    { "a": ["say", "Hello there!"] }', null, null, true]);
check('stüdyo: sürüklenen adımın sonu seçilen kareye oturur (for, gap, son adım); yalnızca o satır değişir', sd.landed, Array(9).fill(true));
check('stüdyo: adımın süresi, beklemesi ve sahne sonu payı ayrılır; en kısa değerler', [sd.timing, sd.mins, sd.tails], [[0.5, 0, false, true, 1.2, true, null], [true, true, true, true], [0, 0.3, 0.7, 2]]);
check('stüdyo: saniye aşağı, koordinat ızgaraya yuvarlanır; geçersiz hedef null döner', [sd.secs, sd.retimeBad], [['1.2', '1.234', '1.999', '0.3', '0', '2', 0, 1.3, 1.5, -1.9], [null, null, null]]);
check('stüdyo: adım sahne içinde yeni sırasına taşınır; bırakma sırası orta noktalara göre', sd.reorder, ['shot,b,a,a,b', 'step 4 moved to 2', [12, 13, 14], null, 0, 2, 3]);
check('stüdyo: oyuncunun yerini yürüyüş hedefi, sahnenin ya da kadronun "at" değeri belirler', sd.targets, ['cast:cast.a.at', 'cast:cast.a.at', 'walk:script.2.a.1.to@2', 'walk:script.2.a.1.to@2', 'cast:cast.b.at', null, 'run:scenes.0.script.0.a.1.to@0', 'scene:scenes.1.cast.a.at', null, 'cast:cast.a.at:shared', 'cast:cast.b.at:shared']);
check('stüdyo: yer değişikliği yalnızca o alanı yazar ("at" yoksa eklenir, "then" korunur)', sd.restage, [[3], '    "a": { "kind": "critter", "at": [-1.25, 0.5] },', 'a to [-1.25, 0.5]', [13], '    { "a":  ["walk", { "to": [2.4, -0.3], "then": "b" }], "gap": 0.5 },', '    "b": { "kind": "robot", "at": [3, 0] },', '    "c": {|      "kind": "kid",|      "at": [0, 1.1]|    },', true, null]);
check('stüdyo: geri alma yığını yazıyı birleştirir, hareketleri ayrı tutar, ileri dalı siler', sd.history, [5, true, false, 'X', null, 'abc!', 'drag', 'abc', 'a', null, false, 'abc', 'X', 'drag', true, false, 'abc', false, 3]);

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
// Yeni şablonlar da öyle: kutu (kapak açıldıktan sonra: ışık, konfeti, etiketler), tablo (kazanan öne çıkmış), fiyat (rakam oturmuş, saat işliyor).
const adLoads = {};
// Her şablondan iki kare (aynı sayfa yüklemesinde, ucuz) ve kare olmayan bir format (geniş tablo: yerleşimi ayrıdır).
for (const [id, f] of [['unboxing', [70, 200]], ['comparison', [215, 100]], ['price-drop', [120, 60]], ['comparison-wide', [215]]]) {
  adLoads[id] = [];
  for (let n = 0; n < 3; n++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=${id}&scale=0.5`);
    adLoads[id].push(await p.evaluate(async (frames) => { await window.__vithree.ready; const out = []; for (const fr of frames) out.push(await window.__vithree.still(fr)); return out.join('|'); }, f));
    await p.close();
  }
}
check('reklam: unboxing, comparison ve price-drop her sayfa yüklemesinde aynı pikselleri verir', Object.keys(adLoads).filter((id) => adLoads[id].some((u) => u !== adLoads[id][0])), []);
// Işık sahnesindeki reklam da öyle (cam, sıvı, ayna zemin, alan derinliği, yazı). Ucuz tutulur: çeyrek boy, iki kare (camın
// ardındaki etikete makro; sıçrama), üç yükleme. Yazılımsal GL'de sahne kendiliğinden taslak kaliteye iner.
{
  const stageLoads = [];
  for (let n = 0; n < 3; n++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=premium-square&scale=0.25`);
    stageLoads.push(await p.evaluate(async () => { await window.__vithree.ready; return [await window.__vithree.still(230), await window.__vithree.still(290)]; }));
    await p.close();
  }
  check('reklam: premium (ışık sahnesi) her sayfa yüklemesinde aynı pikselleri verir', [230, 290].filter((_, i) => stageLoads.some((l) => l[i] !== stageLoads[0][i])), []);
  check('reklam: premium kareleri boş değil ve birbirinden farklı', [stageLoads[0].every((u) => u.length > 5000), new Set(stageLoads[0]).size], [true, 2]);
}

// Film ve gösteri yazıları da öyle. Kök neden: GPU hızlandırmalı 2B tuvalde büyük harfler (ölçüm: 160 piksel kararlı, 170 ve
// üstü değil; Skia bu boydan sonra harfi GPU'da yol olarak çizer) yüklemeden yüklemeye ±1-2 oynar. Başlıklar 200-240 piksel
// yazılır, sonra küçültülür: karede birkaç piksellik 1-2 LSB fark kalır. Yazı tuvalleri artık yazılımsal çizilir
// (core/text.js → context2d). Sekmeler bilerek birlikte açılır: fark en çok o zaman çıkar.
const port = server.httpServer.address().port, soft = process.env.VITHREE_GL === 'software';
const tabs = async (rounds, n, url, fn, arg) => {
  const out = [];
  for (let r = 0; r < rounds; r++) out.push(...await Promise.all(Array.from({ length: n }, async () => {
    const p = await browser.newPage();
    try { await p.goto(url); return await p.evaluate(fn, arg); } finally { await p.close(); }
  })));
  return out;
};
const differing = (names, runs) => names.filter((_, i) => runs.some((r) => r[i] !== runs[0][i]));
// 1) Tuvalin kendisi: başlık (textPlane, textLetters), alt başlık, altyazı, tabela ve duygu balonu. Ucuzdur ve en duyarlısıdır
//    (düzeltmeden önce her çalıştırmada yakalıyordu).
const textNames = ['textPlane 240px', 'textPlane 80px', 'textLetters 240px', 'altyazı', 'tabela', 'duygu balonu'];
const textRuns = await tabs(2, 4, `http://127.0.0.1:${port}/render.html?comp=hello&scale=0.1`, async () => {
  await window.__vithree.ready;
  const { textPlane, textLetters, Subtitles, loadFont } = await import('/src/core/index.js');
  for (const w of ['900', '700']) await loadFont('Inter', (await import(`/node_modules/@fontsource/inter/files/inter-latin-${w}-normal.woff?url`)).default, { weight: w });
  const { createProp, emoteBubble } = await import('/src/kit/index.js');
  const url = (o) => o.material.map.image.toDataURL();
  const subs = new Subtitles([{ from: 0, to: 10, text: 'Got it!', speaker: 'PLUM' }]);
  subs.update({ frame: 3 });
  const maps = [];
  createProp({ kind: 'sign', text: 'ICE CREAM' }).root.traverse((o) => { if (o.material?.map?.image?.toDataURL) maps.push(o.material.map.image.toDataURL()); });
  const held = [];
  emoteBubble({ add: (o) => held.push(o) })({ char: '!', k: 1 }, 0, 1, 0);
  return [
    url(textPlane('OPEN WATER', { font: '900 240px Inter' })), url(textPlane('a film written as a JSON file', { font: '700 80px Inter' })),
    textLetters('CATCH!', { font: '900 240px Inter' }).children.map(url).join(), subs.canvas.toDataURL(), maps[0] ?? null, url(held[0]),
  ];
});
check('yazı: tuvaller her sayfa yüklemesinde aynı pikselleri verir (birlikte açılan sekmeler)', [differing(textNames, textRuns), textRuns[0].every((u) => typeof u === 'string' && u.length > 1000)], [[], true]);
// 2) Bütün kare: bir gösteri (başlığı textPlane) ve bir senaryo filmi (başlık harfleri, tabela, altyazı). Yazılımsal GL'de
//    (CI) sahneleri kurmak pahalıdır: orada yalnızca film, iki sekme ve küçük kare; asıl bekçi yukarıdaki tuval sınamasıdır.
for (const [id, frames] of [['open-water', [30, 100]], ['beach-day', [45, 490]]].slice(soft ? 1 : 0)) {
  const runs = await tabs(1, soft ? 2 : 4, `http://127.0.0.1:${port}/render.html?comp=${id}&scale=${soft ? 0.25 : 0.5}`, async (fr) => {
    await window.__vithree.ready;
    const out = [];
    for (const f of fr) out.push(await window.__vithree.still(f));
    return out;
  }, frames);
  check(`film: ${id} her sayfa yüklemesinde aynı pikselleri verir (birlikte açılan sekmeler)`, differing(frames, runs), []);
}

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

// ───────────────────────── İskeletli model hareketleri · grup kadrajı · eşya tutarak yürüme ─────────────────────────
{
  const g = await page.evaluate(async () => {
    const { compileScript, poseOf, fitGroup } = await import('/src/kit/film.js');
    const out = {};
    // Eşya tutan kollar yürürken kilitlenir: iki kol (hold, carry) ya da yalnız tutan kol (balon).
    const C = compileScript({ cast: { a: { kind: 'kid', at: [-3, 0] }, gift: { kind: 'gift', heldBy: 'a' }, b: { kind: 'kid', at: [-3, 1] }, bal: { kind: 'balloon', heldBy: 'b' }, c: { kind: 'kid', at: [-3, -1] } },
      script: [{ a: ['walk', { to: [3, 0] }], b: ['walk', { to: [3, 1] }], c: ['walk', { to: [3, -1] }] }, { a: ['carry', 'gift'] }, { a: ['run', { to: [-3, 0] }] }] });
    const t1 = C.steps[0].t + 1.5, t3 = C.steps[2].t + 0.6, A = poseOf(C, 'a', t1), B = poseOf(C, 'b', t1), N = poseOf(C, 'c', t1), A3 = poseOf(C, 'a', t3);
    out.locks = [A.walk.amount > 0.9, A.armLock, B.armLock ?? 0, B.armLockL, N.armLock ?? 0, N.armLockL ?? 0, A3.armLock];
    out.talk = (() => { const T = compileScript({ cast: { a: { kind: 'model' } }, script: [{ a: ['say', 'Hello there, friend.'] }, { for: 1 }] }); const st = T.steps[0]; return [poseOf(T, 'a', (st.t + st.t1) / 2).talk, poseOf(T, 'a', st.t1 + 0.9).talk ?? 0]; })();
    // Kadraj: sığan grup aynen kalır; sığmayan grupta herkes pay içinde kalır (yatay izdüşüm, kameraya yakınlık dahil).
    const tan = Math.tan((30 * Math.PI) / 360), fits = [];
    for (const n of [2, 5, 8]) for (const aspect of [16 / 9, 1, 9 / 16]) for (const az of [0, 0.6]) {
      const P = Array.from({ length: n }, (_, i) => ({ x: i * 1.5 - (n - 1) * 0.75, z: (i % 2) * 0.8, h: 2, r: 0.6 }));
      const cz = P.reduce((s, p) => s + p.z, 0) / n, T = tan * aspect * 0.94, d0 = 6;
      const f = fitGroup(P, 0, 1.1, cz, az, 0.09, d0, T), el = 0.09;
      const worst = Math.max(...P.flatMap((p) => [-1, 1].map((sd) => {
        const a = p.x * Math.cos(az) - (p.z - cz) * Math.sin(az) + sd * p.r - f.shift, depth = f.dist - ((p.x * Math.sin(az) + (p.z - cz) * Math.cos(az)) * Math.cos(el) + p.r);
        return Math.abs(a) / (depth * tan * aspect);
      })));
      fits.push(worst <= 0.9401 && f.dist >= d0);
    }
    out.fits = fits.every(Boolean);
    const roomy = fitGroup([{ x: -0.8, z: 0, h: 2, r: 0.6 }, { x: 0.8, z: 0, h: 2, r: 0.6 }], 0, 1.1, 0, 0, 0.09, 12, tan * (16 / 9) * 0.94);
    out.roomy = [roomy.dist, roomy.shift];
    return out;
  });
  check('tutma: hold ve carry yürürken iki kolu, balon yalnız sol kolu kilitler; eli boş olan sallar', g.locks, [true, 1, 0, 1, 0, 0, 1]);
  check('model: konuşma zarfı replik boyunca 1, sonrasında 0', g.talk, [1, 0]);
  check('kadraj: 2, 5 ve 8 kişi her en-boyda (yatay, kare, dikey) ve yandan bakışta pay içinde kalır', g.fits, true);
  check('kadraj: zaten sığan grup aynen kalır', g.roomy, [12, 0]);

  // İskeletli model: kemik katmanı kareler arasında birikmez (aynı kare, arada başka kareler çizilse de aynı pikseller) ve
  // sayfa yeniden yüklendiğinde de aynı çıkar. Kareler: yürüme, klipli el sallama, konuşma, klipsiz dans (tilki koşarken).
  const shots = [];
  for (let i = 0; i < 2; i++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=robot-and-fox&scale=0.25`);
    shots.push(await p.evaluate(async (again) => {
      await window.__vithree.ready;
      const fr = [105, 148, 210, 440], a = [];
      for (const f of fr) a.push(await window.__vithree.still(f));
      if (!again) return a;
      const b = [];
      for (const f of [...fr].reverse()) b.unshift(await window.__vithree.still(f));
      return [a, b];
    }, i === 0));
    await p.close();
  }
  const [[first, back], fresh] = shots;
  check('model: aynı kare, arada başka kareler çizilse de aynı pikseller', [105, 148, 210, 440].filter((_, i) => first[i] !== back[i]), []);
  check('model: aynı kare her sayfa yüklemesinde aynı pikseller', [105, 148, 210, 440].filter((_, i) => first[i] !== fresh[i]), []);
}

// ───────────────────────── Işık sahnesi (lightstage): yerleşim, kapalı biçimli hareket, yeniden kurulum ─────────────────────────
{
  const L = await page.evaluate(async () => {
    const K = await import('/src/kit/index.js');
    const out = {};
    // Kap: yüzey noktaları gövdenin üstünde, normaller birim ve dışa dönük; ön yüz +z'ye bakar.
    const v = K.createVessel({ width: 0.06, depth: 0.032, height: 0.08 }), [f0, f1] = v.faces.front;
    const pts = [0.03, 0.2, 0.41, 0.66, 0.9].map((u) => v.surface(u, 0.5));
    const mid = v.surface((f0 + f1) / 2, 0.5);
    out.vessel = [pts.every((s) => Math.abs(Math.hypot(...s.normal) - 1) < 1e-6 && s.normal[0] * s.position[0] + s.normal[2] * s.position[2] > 0), Math.abs(mid.position[2] - 0.016) < 1e-9 && mid.normal[2] > 0.999, v.level > v.base && v.level < v.height, v.inner.x < 0.03 && v.inner.z < 0.016];
    // Damlalar: tohumla kararlı, başka tohum başka yerleşim, hiçbiri üst üste binmez, hepsi yüzeyde.
    const place = (a, b) => v.surface(f0 + (f1 - f0) * a, b), opt = { place, count: 400, seed: 3, size: [0.0002, 0.0012] };
    const A = K.dropletLayout(opt), B = K.dropletLayout(opt), C = K.dropletLayout({ ...opt, seed: 4 });
    let overlap = 0, off = 0;
    for (let i = 0; i < A.count; i++) {
      if (Math.abs(A.data[i * 10 + 2] - 0.016) > 1e-6) off++;
      for (let j = i + 1; j < A.count; j++) if (Math.hypot(A.data[i * 10] - A.data[j * 10], A.data[i * 10 + 1] - A.data[j * 10 + 1], A.data[i * 10 + 2] - A.data[j * 10 + 2]) < A.data[i * 10 + 6] + A.data[j * 10 + 6]) overlap++;
    }
    out.layout = [A.count > 300, A.data.join() === B.data.join(), A.data.join() !== C.data.join(), overlap, off];
    // Koşucu: yol zamanla azalmaz, başlamadan önce 0; damlalar saf (araya başka zaman girse de aynı matrisler).
    const travel = Array.from({ length: 60 }, (_, i) => K.runnerTravel(i * 0.1, { start: 0.5, pace: 0.4, seed: 9 }));
    const dew = K.createDroplets({ ...opt, runners: 2 }), snap = () => Array.from(dew.instanceMatrix.array).join();
    dew.update(2.2); const d1 = snap(); dew.update(0.3); const d0 = snap(); dew.update(2.2);
    out.runner = [travel[0] === 0 && travel[4] === 0, travel.every((x, i) => !i || x >= travel[i - 1]), travel[59] > 0.8, d1 === snap(), d1 !== d0];
    // Kabarcıklar: kutunun içinde, saf.
    const bub = K.createBubbles({ bounds: v.inner, count: 30 });
    const inside = [0, 0.7, 3.1, 9.4].every((t) => bub.bubbles.every((_, i) => { const [x, y, z] = bub.at(i, t); return Math.abs(x) <= v.inner.x && Math.abs(z) <= v.inner.z && y >= v.inner.y0 && y <= v.inner.y1; }));
    out.bubbles = [inside, bub.at(3, 1.5).join() === bub.at(3, 1.5).join(), bub.at(3, 1.5).join() !== bub.at(3, 1.6).join()];
    // Sıçrama: çarpmadan önce taç yok, damla düşüyor; taç yükselip iner; damlacıklar kopmadan önce yok, yerçekimiyle düşer; durum tutulmaz.
    const sp = K.createSplash({ seed: 8 }), S = (t) => K.splashState(t), tip = sp.flights.findIndex((fl) => fl.tip);
    const pos = () => Array.from(sp.crown.geometry.attributes.position.array).join();
    sp.update(0.03); const c1 = pos(); sp.update(0.08); sp.update(0.03);
    const te = sp.flights[tip].ue * 0.1;
    out.splash = [S(-0.01).height === 0 && S(-0.01).dropY > 0.0028, S(0.03).height > S(0.005).height && S(0.03).height > S(0.095).height, S(0.06).radius > S(0.02).radius, c1 === pos(), sp.flight(tip, te - 0.001)[3] === 0 && sp.flight(tip, te + 0.01)[3] > 0, sp.ripple(0.02).length];
    // Bilinmeyen adlar açık hata verir.
    const err = (fn) => { try { fn(); return ''; } catch (e) { return e.message.slice(0, 34); } };
    out.errors = [err(() => K.metalMaterial({ finish: 'chrome' })), err(() => K.dropletLayout({})), err(() => K.createBubbles({}))];
    out.stable = K.stableShaders();
    // Eski izler yerinde durur, koşucular iner; damla biçimi örnek başına; sıvı kabın kutusunu bilir; cam içi yansıma ayrı program.
    const wet = K.createDroplets({ ...opt, runners: 1, trails: 2 });
    out.trails = [wet.runners.length, wet.runnerAt(1, 0.4) === wet.runnerAt(1, 7), wet.runnerAt(0, 0.4) > wet.runnerAt(0, 7), wet.count === wet.layout.count + 3 * 27, wet.geometry.attributes.aDrop.count === wet.count];
    const lu = v.liquid.material.userData.uniforms, free = K.liquidMaterial().userData.uniforms;
    out.liquid = [lu.uLiqHi.value.y === v.level && lu.uLiqLo.value.y === v.base && lu.uLiqHi.value.x === v.inner.x, 'uLiqLo' in free, K.glassMaterial().customProgramCacheKey() !== K.glassMaterial({ inner: 0.2 }).customProgramCacheKey()];
    // Taç: parmaklar tohumla kararlı, tohumlar ayrışır; düzensizlikte aralıklar ve boylar eşit değil, 0'da eşit.
    const fing = (o) => K.createSplash(o).fingers, gaps = (F) => F.map((f, i) => (F[(i + 1) % F.length].th - f.th + 2 * Math.PI) % (2 * Math.PI)), spread = (a) => Math.max(...a) - Math.min(...a);
    out.fingers = [JSON.stringify(fing({ seed: 8 })) === JSON.stringify(fing({ seed: 8 })), JSON.stringify(fing({ seed: 8 })) !== JSON.stringify(fing({ seed: 9 })), spread(gaps(fing({ seed: 8 }))) > 0.05, spread(fing({ seed: 8 }).map((f) => f.amp)) > 0.3, spread(gaps(fing({ seed: 8, irregular: 0 }))) < 1e-9 && spread(fing({ seed: 8, irregular: 0 }).map((f) => f.amp)) < 1e-9];
    out.materials = [K.glassMaterial().transmission, K.liquidMaterial().transmission, K.metalMaterial().anisotropy > 0, K.lacquerMaterial().clearcoat, Object.keys(K.LIGHT_RIGS).join(), Object.keys(K.LIGHTSTAGE_QUALITY).join()];
    return out;
  });
  check('ışık sahnesi: kabın yüzeyi (birim, dışa dönük normal; ön yüz +z), sıvı düzeyi ve iç kutu', L.vessel, [true, true, true, true]);
  check('ışık sahnesi: damla yerleşimi tohumla kararlı, tohumlar ayrışır, üst üste binme yok, hepsi yüzeyde', L.layout, [true, true, true, 0, 0]);
  check('ışık sahnesi: koşucu damla beklemeden sonra iner, yolu azalmaz; damlalar saf', L.runner, [true, true, true, true, true]);
  check('ışık sahnesi: kabarcıklar sıvının içinde kalır ve saf', L.bubbles, [true, true, true]);
  check('ışık sahnesi: sıçrama kapalı biçimli (taç yükselip iner, damlacık kopar, durum tutulmaz)', L.splash, [true, true, true, true, true, 4]);
  check('ışık sahnesi: bilinmeyen yüzey ve eksik seçenekler açık hata verir', L.errors, ['Light stage: unknown metal finish ', 'Droplets: "place(a, b)" is require', 'Bubbles: "bounds" { x, z, y0, y1 }']);
  check('ışık sahnesi: eski izler yerinde durur, koşucu iner; iz ve biçim örnekleri sayıca tam', L.trails, [3, true, true, true, true]);
  check('ışık sahnesi: kabın sıvısı kutusunu bilir (düzey, taban, iç genişlik), serbest sıvı bilmez; cam içi yansıma ayrı program', L.liquid, [true, false, true]);
  check('ışık sahnesi: taç parmakları tohumla kararlı ve düzensiz (aralık, boy); irregular 0 → eşit', L.fingers, [true, true, true, true, true]);
  check('ışık sahnesi: three.js iletim parçasında isinf/isnan kalmadı (bütün iletimli malzemeler sayfa yüklemeleri arasında bayt-özdeş)', L.stable, { transmission: true });
  check('ışık sahnesi: cam iletimli, sıvı opak, metal anizotropik, lake vernikli; düzenler ve nitelik düzeyleri', L.materials, [1, 0, true, 1, 'softbox,strips,bright', 'draft,standard,high']);

  // Film: aynı kare, arada başka kareler çizilse de aynı; aynı sayfada yeniden kurulum ve taze sayfa da aynı pikselleri verir.
  // Yazılımsal GL'de (CI) her kurulum pahalıdır (ortam küpü, onlarca gölgelendirici, işlemcide iletim geçişleri): orada tek sayfa,
  // tek kurulum, küçük kare; yalnız "kare, araya başka kare girse de aynı" sınanır. Yeniden kurulum ve taze sayfa GPU'da sınanır.
  const soft = process.env.VITHREE_GL === 'software', frames = soft ? [300, 60] : [60, 300, 440];
  const shots = [];
  for (let i = 0; i < (soft ? 1 : 2); i++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.25`);
    shots.push(await p.evaluate(async (again, frames, scale, revisit) => {
      const { compositions } = await import('/src/compositions/index.js');
      const { mount } = await import('/src/core/index.js');
      const run = async (order) => {
        const canvas = document.createElement('canvas'), inst = await mount(compositions['amber-light'], { canvas, scale }), out = {};
        let back = null;
        for (const f of order) { await inst.prepareFrame(f); inst.renderFrame(f); out[f] = canvas.toDataURL(); }
        if (revisit) { await inst.prepareFrame(order[0]); inst.renderFrame(order[0]); back = canvas.toDataURL(); }
        inst.dispose(); inst.renderer.forceContextLoss();
        return [...frames.map((f) => out[f]), back];
      };
      const a = await run(frames);
      return again ? [a, await run([...frames].reverse())] : [a];
    }, i === 0 && !soft, frames, soft ? 0.125 : 0.25, soft));
    await p.close();
  }
  const first = shots[0][0].slice(0, frames.length);
  if (soft) check('amber-light: kare, araya başka kare girse de aynı pikselleri verir (yazılımsal GL: tek kurulum)', shots[0][0][frames.length] === first[0], true);
  else {
    const second = shots[0][1], fresh = shots[1][0];
    check('amber-light: yeniden kurulum (kareler ters sırayla) aynı pikselleri verir', frames.filter((_, i) => first[i] !== second[i]), []);
    check('amber-light: aynı kare her sayfa yüklemesinde aynı pikselleri verir', frames.filter((_, i) => first[i] !== fresh[i]), []);
  }
  check('amber-light: kareler boş değil ve birbirinden farklı', [first.every((u) => u.length > (soft ? 1500 : 5000)), new Set(first).size], [true, frames.length]);
}

// Gezegen: tarif ve yardımcılar saf ve tohumla kararlı; film aynı kareyi yeniden kurulumda ve taze sayfada aynı piksellerle verir.
{
  const page2 = await browser.newPage();
  await page2.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.25`);
  const P = await page2.evaluate(async () => {
    const K = await import('/src/kit/index.js');
    const out = {}, J = (v) => JSON.stringify(v);
    const a = K.planetRecipe({ seed: 7 }), b = K.planetRecipe({ seed: 7 }), c = K.planetRecipe({ seed: 8 });
    out.recipe = [J(a) === J(b), J(a) !== J(c), a.type, K.planetRecipe({ seed: 'x', type: 'any' }).type === K.planetRecipe({ seed: 'x', type: 'any' }).type, K.planetRecipe({ seed: 3, type: 'gas' }).rings !== null];
    // Deniz düzeyi istenen kara oranını verir: küreye yayılmış örneklerin o kadarı suyun üstünde.
    let land = 0; const N = 1500;
    for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), t = i * 2.399963229728653; if (K.planetHeight([Math.cos(t) * r, y, Math.sin(t) * r], a) > 0) land++; }
    out.land = [Math.abs(land / N - a.terrain.land) < 0.04, K.planetHeight([0.3, 0.5, 0.2], a) === K.planetHeight([0.3, 0.5, 0.2], b), K.planetHeight([0.3, 0.5, 0.2], a) !== K.planetHeight([0.3, 0.5, 0.2], c)];
    // Güneş ufka indikçe kızarır ve söner; gezegenin gölgesinde hiç ışık kalmaz.
    const hi = K.sunTransmittance(1), lo = K.sunTransmittance(0.02), under = K.sunTransmittance(-0.3);
    out.sun = [hi[0] > 0.9 && hi[2] > 0.7, lo[0] > lo[1] && lo[1] > lo[2], lo[0] < hi[0], under.every((v) => v < 1e-6), K.sunTransmittance(-0.05, 0.064)[0] > 0.5];
    const s1 = K.starCatalog({ seed: 4, count: 500 }), s2 = K.starCatalog({ seed: 4, count: 500 }), s3 = K.starCatalog({ seed: 5, count: 500 });
    let unit = true; for (let i = 0; i < 500; i++) unit = unit && Math.abs(Math.hypot(s1[i * 7], s1[i * 7 + 1], s1[i * 7 + 2]) - 1) < 1e-4;
    out.stars = [s1.length, s1.join() === s2.join(), s1.join() !== s3.join(), unit];
    const m = a.moons[0];
    out.moon = [a.moons.length, Math.abs(Math.hypot(...K.moonPosition(m, 3)) - m.distance) < 1e-6, K.moonPosition(m, 3).join() === K.moonPosition(m, 3).join()];
    const err = (fn) => { try { fn(); return ''; } catch (e) { return e.message.slice(0, 30); } };
    out.errors = [err(() => K.planetRecipe({ type: 'lava' })), err(() => K.planetQuality(null, 'ultra')), err(() => K.createPlanet({}))];
    out.names = [Object.keys(K.PLANET_TYPES).join(), Object.keys(K.PLANET_QUALITY).join(), K.planetQuality(null, 'draft').clouds < K.planetQuality(null, 'high').clouds];
    return out;
  });
  await page2.close();
  check('gezegen: tarif tohumla kararlı, tohumlar ayrışır; tür tohumdan seçilebilir; gaz devinin halkası var', P.recipe, [true, true, 'terran', true, true]);
  check('gezegen: deniz düzeyi istenen kara oranını verir; yükseklik saf', P.land, [true, true, true]);
  check('gezegen: güneş ufukta kızarır ve söner, gölgede kaybolur, yörüngeden ufkun altında da görünür', P.sun, [true, true, true, true, true]);
  check('gezegen: yıldız kataloğu tohumla kararlı, yönler birim', P.stars, [3500, true, true, true]);
  check('gezegen: ay yörüngesinde, konumu saf', P.moon, [1, true, true]);
  check('gezegen: bilinmeyen tür, nitelik ve eksik renderer açık hata verir', P.errors, ['Planet: unknown type "lava" (k', 'Planet: unknown quality "ultra', 'Planet: "renderer" is required']);
  check('gezegen: türler ve nitelik düzeyleri', P.names, ['terran,desert,ice,gas', 'draft,standard,high', true]);

  // Film: yazılımsal GL'de (CI) tek sayfa, tek kurulum, küçük kare: "kare, araya başka kare girse de aynı". GPU'da yeniden kurulum ve taze sayfa da.
  const soft = process.env.VITHREE_GL === 'software', frames = soft ? [250, 60] : [60, 250];
  const shots = [];
  for (let i = 0; i < (soft ? 1 : 2); i++) {
    const p = await browser.newPage();
    await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/render.html?comp=hello&scale=0.25`);
    shots.push(await p.evaluate(async (again, frames, scale, revisit) => {
      const { compositions } = await import('/src/compositions/index.js');
      const { mount } = await import('/src/core/index.js');
      const run = async (order) => {
        const canvas = document.createElement('canvas'), inst = await mount(compositions['orbital-dawn'], { canvas, scale }), out = {};
        let back = null;
        for (const f of order) { await inst.prepareFrame(f); inst.renderFrame(f); out[f] = canvas.toDataURL(); }
        if (revisit) { await inst.prepareFrame(order[0]); inst.renderFrame(order[0]); back = canvas.toDataURL(); }
        inst.dispose(); inst.renderer.forceContextLoss();
        return [...frames.map((f) => out[f]), back];
      };
      const a = await run(frames);
      return again ? [a, await run([...frames].reverse())] : [a];
    }, i === 0 && !soft, frames, soft ? 0.125 : 0.25, soft));
    await p.close();
  }
  const first = shots[0][0].slice(0, frames.length);
  if (soft) check('orbital-dawn: kare, araya başka kare girse de aynı pikselleri verir (yazılımsal GL: tek kurulum)', shots[0][0][frames.length] === first[0], true);
  else {
    check('orbital-dawn: yeniden kurulum (kareler ters sırayla) aynı pikselleri verir', frames.filter((_, i) => first[i] !== shots[0][1][i]), []);
    check('orbital-dawn: aynı kare her sayfa yüklemesinde aynı pikselleri verir', frames.filter((_, i) => first[i] !== shots[1][0][i]), []);
  }
  check('orbital-dawn: kareler boş değil ve birbirinden farklı', [first.every((u) => u.length > (soft ? 1200 : 5000)), new Set(first).size], [true, frames.length]);
}

// ───────────────────────── Canlandırma: ağız şekilleri · kaymayan ayak · hacmi koruyan ezilme · belirlenimcilik ─────────────────────────
{
  const an = await page.evaluate(async () => {
    const { compileScript, poseOf } = await import('/src/kit/film.js');
    const { createCharacter } = await import('/src/kit/character.js');
    const M = await import('/src/kit/motion.js');
    const sh = (T, u) => { const [o, w, t, g] = M.mouthShape(T, u * T.total); return { o, w, t, g }; };
    const out = {}, frac = (x) => x - Math.floor(x), r3 = (x) => +x.toFixed(3);
    // Ağız: aynı metin → aynı iz; girdi değişmez; şekiller harfe uyar (m kapalı, a açık, o yuvarlak, i geniş, f dişli); Türkçe harfler de eşlenir.
    const text = 'Mama, we flew so far!', before = text.slice(), tr = M.visemeTrack(text), tr2 = M.visemeTrack(text);
    out.pure = [text === before, JSON.stringify(tr.segs) === JSON.stringify(tr2.segs) && tr.total === tr2.total, JSON.stringify(sh(tr, 0.37)) === JSON.stringify(sh(tr2, 0.37))];
    const at = (s, x) => sh(M.visemeTrack(s), x), mid = (s) => at(s, 0.5);
    const m = mid('mmmmm'), a = mid('aaaaa'), o = mid('ooooo'), e = mid('eeeee'), f = mid('fffff');
    out.shapes = [m.o < 0.08, a.o > 0.7, o.w < -0.3, e.w > 0.3, f.t > 0.5, a.o > e.o];
    out.ends = [r3(at('Hello there.', -0.2).o), r3(at('Hello there.', 1.2).o)]; // replik kapalı ağızla başlar ve biter
    out.turkish = [mid('şşşşş').o > 0, mid('üüüüü').w < 0, mid('ııııı').o > 0.2, M.visemeTrack('Çok güzel, değil mi?').segs.length > 8];
    out.bounded = (() => { const T = M.visemeTrack('Why, hello! Is this the way to the moon?'); for (let i = 0; i <= 200; i++) { const s = sh(T, i / 200); if (!(s.o >= 0 && s.o <= 1 && Math.abs(s.w) <= 1 && Number.isFinite(s.t))) return false; } return true; })();
    out.smooth = (() => { const T = M.visemeTrack('Why, hello! Is this the way to the moon?'); let w = 0, p = sh(T, 0).o; for (let i = 1; i <= 400; i++) { const q = sh(T, i / 400).o; w = Math.max(w, Math.abs(q - p)); p = q; } return w < 0.2; })();

    // Kaymayan ayak: yerdeki ayağın dünya konumu (gövde yolu + bacağın öne-arkaya ofseti) bir karede en çok 4 mm oynar.
    const slide = (kind, opt = {}) => {
      const to = [3, 0.5], from = [-3, 0], C = compileScript({ voices: false, music: false, cast: { a: { kind, at: from, ...opt.cast } }, script: [{ a: [opt.run ? 'run' : 'walk', { to, ...(opt.gait && { gait: opt.gait }) }] }, { for: 1 }] });
      const st = C.steps[0], ang = Math.atan2(to[1] - from[1], to[0] - from[0]), sc = opt.cast?.scale ?? 1; let worst = 0, n = 0, prev = null, gait = null;
      for (let t = st.t; t <= st.t1 + 0.5; t += 1 / 60) {
        const p = poseOf(C, 'a', t), w = p.walk;
        if (!w || !(w.amount > 0.999) || !w.F) { prev = null; continue; }
        gait = w.quadGait ?? w.gait;
        const along = (p.x - from[0]) * Math.cos(ang) + (p.z - from[1]) * Math.sin(ang), feet = [];
        if (w.quadGait) { const Q = M.QUAD_GAITS[w.quadGait]; for (let i = 0; i < 4; i++) { const q = M.quadLeg(w.phase, i, Q, w.F); feet.push(q.stance ? along + q.d * sc : null); } }
        else { const W = { ...M.GAITS[w.gait], F: w.F, duty: w.duty }; for (const off of [0, 0.5]) { const c = frac(w.phase / (2 * Math.PI) + w.duty / 2 + off); feet.push(c < w.duty ? along + M.legPose(c, W).d * sc : null); } }
        if (prev) feet.forEach((v, i) => { if (v != null && prev[i] != null) { worst = Math.max(worst, Math.abs(v - prev[i])); n++; } });
        prev = feet;
      }
      return [gait, n > 20, worst < 0.004, r3(worst)];
    };
    out.slide = [slide('kid'), slide('blob'), slide('robot', { cast: { scale: 1.3 } }), slide('critter', { gait: 'sneak' }), slide('kid', { gait: 'skip' }), slide('bird', { run: true }), slide('dog'), slide('cat', { run: true }), slide('animal', { cast: { species: 'cow' } })];
    out.quadBySpeed = [6, 2.4, 0.9].map((secs) => { const C = compileScript({ voices: false, cast: { a: { kind: 'dog', at: [-3, 0] } }, script: [{ a: ['walk', { to: [3, 0], for: secs }] }] }); return poseOf(C, 'a', C.steps[0].t + secs / 2).walk.quadGait; });
    // Aynı şey kurulmuş iskelette: yere basan ayak bileğinin dünya konumu kareden kareye yerinde kalır (gövde o sırada ~30 mm/kare ilerler);
    // bilek, duruştaki yüksekliğinin 20 mm'den fazla altına inmez (ayak yere gömülmez).
    const rigSlide = (kind, opt = {}) => {
      const from = [-3, 0], to = [3, 0.5], cast = { kind, at: from }, C = compileScript({ voices: false, music: false, cast: { a: cast }, script: [{ a: [opt.run ? 'run' : 'walk', { to, ...(opt.gait && { gait: opt.gait }) }] }, { for: 1 }] });
      const ch = createCharacter(cast), ankles = [], st = C.steps[0];
      ch.root.traverse((o) => { if (o.userData.ankle) ankles.push(o.userData.ankle); });
      const read = (t) => { ch.apply(poseOf(C, 'a', t)); ch.root.updateMatrixWorld(true); return ankles.map((a) => { const e = a.matrixWorld.elements; return [e[12], e[13], e[14]]; }); };
      const rest = read(st.t - 0.05), floor = Math.min(...rest.map((a) => a[1]));
      let worst = 0, n = 0, low = 9, prev = null, pon = null, body = 0, px = null;
      for (let t = st.t; t <= st.t1; t += 1 / 60) {
        const p = poseOf(C, 'a', t), now = read(t);
        for (const a of now) low = Math.min(low, a[1]);
        if (!(p.walk?.amount > 0.999)) { prev = null; px = null; continue; }
        if (px != null) body = Math.max(body, Math.hypot(p.x - px[0], p.z - px[1]));
        const w = p.walk, on = [0, 0.5].map((off) => { const c = frac(w.phase / (2 * Math.PI) + w.duty / 2 + off) / w.duty; return c > 0.06 && c < 0.94 && Math.abs(p.rotY - poseOf(C, 'a', t - 1 / 60).rotY) < 0.004; }); // gövde dönerken (yola çıkış) ayak topuğunda döner: o kareler sayılmaz
        if (prev) now.forEach((a, i) => { if (on[i] && pon[i]) { worst = Math.max(worst, Math.hypot(a[0] - prev[i][0], a[2] - prev[i][2])); n++; } });
        prev = now; pon = on; px = [p.x, p.z];
      }
      return [ankles.length, n > 20, worst < body * 0.2, low > floor - 0.02, r3(worst), r3(body), r3(floor - low)];
    };
    out.rig = [rigSlide('kid'), rigSlide('critter', { gait: 'sneak' }), rigSlide('blob'), rigSlide('robot', { run: true }), rigSlide('kid', { gait: 'tired' })];
    // Yürüyüş tam sayıda adımdır: geçiş pozunda başlar ve biter (faz π'nin katı).
    out.wholeSteps = ['kid', 'blob', 'dog'].map((kind) => { const C = compileScript({ voices: false, cast: { a: { kind, at: [-2, 0] } }, script: [{ a: ['walk', { to: [2.3, 0.4] }] }] }); const mv = C.actors?.a?.moves?.[0] ?? null; return mv ? [Number.isInteger(mv.steps), Math.abs(mv.turns / Math.PI - Math.round(mv.turns / Math.PI)) < 1e-9] : null; });
    // Yol: 0'dan 1'e, hiç geri gitmeden; tersi kendisini geri verir.
    out.travel = (() => { let ok = M.travel(0, 0.2, 0.1) === 0 && Math.abs(M.travel(1, 0.2, 0.1) - 1) < 1e-9, p = 0; for (let i = 1; i <= 100; i++) { const v = M.travel(i / 100, 0.2, 0.1); if (v < p - 1e-12) ok = false; p = v; } return [ok, Math.abs(M.travel(M.travelInv(0.37, 0.2, 0.1), 0.2, 0.1) - 0.37) < 1e-6]; })();

    // Ezilme hacmi korur: x·y·z = 1.
    out.volume = [0.55, 0.8, 1, 1.25, 1.6].map((s) => { const [x, y, z] = M.squashScale(s); return Math.abs(x * y * z - 1) < 1e-9 && y === s; });
    // Zıplayış: ezilme ve uzama var, ayak yerin altına inmez, sonunda dinlenme pozuna döner.
    out.jump = (() => { const C = compileScript({ voices: false, cast: { a: { kind: 'kid' } }, script: [{ a: 'jump' }, { for: 1.2 }] }); const st = C.steps[0]; let lo = 9, hi = 0, minY = 9, maxY = -9; for (let t = st.t - 0.1; t < st.t1 + 0.6; t += 1 / 60) { const p = poseOf(C, 'a', t), s = p.squash ?? 1; lo = Math.min(lo, s); hi = Math.max(hi, s); minY = Math.min(minY, p.y ?? 0); maxY = Math.max(maxY, p.y ?? 0); } const end = poseOf(C, 'a', st.t1 + 1.1); return [lo < 0.9, hi > 1.08, minY > -1e-6, maxY > 0.5, Math.abs((end.squash ?? 1) - 1) < 0.01]; })();

    // Belirlenimcilik: poz yalnız zamanın işlevidir (sıra, tekrar ve yeniden derleme sonucu değiştirmez); kurulum girdiyi değiştirmez.
    const spec = { cast: { a: { kind: 'critter', ears: 'bunny', tail: 'long', at: [-2, 0] }, b: { kind: 'dog', at: [2, 0] }, ball: { kind: 'ball', heldBy: 'a' } },
      script: [{ a: ['say', 'Do you want to play? Yes!'] }, { b: ['run', { to: [0, 0.6] }], a: ['whisper', 'No way…'] }, { a: ['throw', { prop: 'ball', to: 'b' }] }, { a: 'yawn', b: 'stretch' }, { a: ['walk', { to: [-3, 0], gait: 'tired' }] }] };
    const frozen = JSON.stringify(spec), C1 = compileScript(spec), C2 = compileScript(JSON.parse(frozen));
    const ts = Array.from({ length: 40 }, (_, i) => 0.2 + i * 0.37), snap = (C, t) => JSON.stringify(['a', 'b', 'ball'].map((n) => poseOf(C, n, t)));
    const fwd = ts.map((t) => snap(C1, t)), rev = [...ts].reverse().map((t) => snap(C1, t)).reverse(), other = ts.map((t) => snap(C2, t));
    out.deterministic = [JSON.stringify(spec) === frozen, fwd.every((s, i) => s === rev[i]), fwd.every((s, i) => s === other[i]), new Set(fwd).size > 30];
    out.finite = ts.every((t) => ['a', 'b', 'ball'].every((n) => { const p = poseOf(C1, n, t); return [p.x, p.y, p.z, p.rotY, p.squash ?? 1, p.face?.mouth ?? 0, ...(p.sec?.f ?? []), ...(p.sec?.y ?? []), ...(p.sec?.yaw ?? [])].every(Number.isFinite); }));
    // Göz kırpma zamanlayıcıyla değil oyunla gelir: plan derlemede çıkar, replik sonları ve bakış değişimleri kırpma getirir.
    out.blinks = (() => { const b = C1.actors?.a?.blinks; return b ? [b.length > 2, b.every((x, i) => i === 0 || x > b[i - 1])] : null; })();
    // Replikten jest: soru kaş kaldırır; dinleyen tepki verir. Yeni kelimeler bilinir, bilinmeyen yürüyüş tarzı sayılarak reddedilir.
    out.cues = [M.lineCues('Are you sure?').some((c) => c.type === 'ask'), M.lineCues('No! Stop!').some((c) => c.type === 'no'), M.lineCues('Yes, you can.').map((c) => c.type).filter((x) => x === 'yes' || x === 'you').length];
    out.acting = [(C1.actors?.a?.gest?.length ?? 0) > 0, (C1.actors?.b?.react?.length ?? 0) > 0];
    try { compileScript({ cast: { a: { kind: 'kid' } }, script: [{ a: ['walk', { to: [1, 0], gait: 'moonwalk' }] }] }); out.badGait = null; } catch (err) { out.badGait = err.message; }
    return out;
  });
  check('canlandırma: ağız izi saf (girdi değişmez, aynı metin → aynı iz ve şekil)', an.pure, [true, true, true]);
  check('canlandırma: ağız şekli harfe uyar (m kapalı, a açık, o yuvarlak, e geniş, f dişli)', an.shapes, [true, true, true, true, true, true]);
  check('canlandırma: replik kapalı ağızla başlar ve biter; Türkçe harfler eşlenir', [an.ends, an.turkish], [[0, 0], [true, true, true, true]]);
  check('canlandırma: ağız şekli sınırlar içinde ve sıçramasız', [an.bounded, an.smooth], [true, true]);
  check('canlandırma: yerdeki ayak kaymaz (kare başına < 4 mm)', an.slide.map((s) => s.slice(0, 3)), [['walk', true, true], ['walk', true, true], ['walk', true, true], ['sneak', true, true], ['skip', true, true], ['run', true, true], ['trot', true, true], ['gallop', true, true], ['trot', true, true]]);
  console.log('    en büyük ayak kayması (birim/kare):', an.slide.map((s) => `${s[0]} ${s[3]}`).join(' · '));
  check('canlandırma: iskelette de yere basan ayak yerinde kalır ve yerin altına inmez', an.rig.map((s) => s.slice(0, 4)), [[2, true, true, true], [2, true, true, true], [2, true, true, true], [2, true, true, true], [2, true, true, true]]);
  console.log('    iskelet: ayak kayması / gövde hızı (birim/kare), yerin altına iniş:', an.rig.map((s) => `${s[4]}/${s[5]} ↓${s[6]}`).join(' · '));
  check('canlandırma: dört ayaklı yürüyüşü hıza göre seçilir (yürüme, tırıs, dörtnal)', an.quadBySpeed, ['walk', 'trot', 'gallop']);
  check('canlandırma: yürüyüş tam adımdır; yol tekdüze ve tersinir', [an.wholeSteps, an.travel], [[[true, true], [true, true], [true, true]], [true, true]]);
  check('canlandırma: ezilme hacmi korur (x·y·z = 1)', an.volume, [true, true, true, true, true]);
  check('canlandırma: zıplayış ezilir, uzar, yerin altına inmez ve yerine oturur', an.jump, [true, true, true, true, true]);
  check('canlandırma: poz yalnız zamanın işlevi (sıra, tekrar, yeniden derleme aynı sonucu verir)', an.deterministic, [true, true, true, true]);
  check('canlandırma: pozlar sonlu sayılar; kırpma planı sıralı', [an.finite, an.blinks], [true, [true, true]]);
  check('canlandırma: replikten jest ve dinleyici tepkisi', [an.cues, an.acting], [[true, true, 2], [true, true]]);
  check('canlandırma: bilinmeyen yürüyüş tarzı bilinenleri sayarak hata verir', an.badGait, 'Screenplay, step 1: unknown gait "moonwalk" for a (known: bouncy, skip, shuffle, tired, sneak, march, stomp)');
}

await browser.close();
await server.close();
process.exit(failed ? 1 : 0);
