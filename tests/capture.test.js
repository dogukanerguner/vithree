// vithree capture: yerel örnek siteye karşı (tests/fixtures/site). İnternet gerekmez.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brandColors, brandName, brandOf, capture, fillTemplate, newFrom, parseCapture } from '../cli/capture.js';
import { serveSite } from './fixtures/site-server.mjs';

// WebP ölçüsü (VP8 kayıplı biçim).
const webp = (f) => { const b = readFileSync(f); assert.equal(b.toString('latin1', 8, 15), 'WEBPVP8'); return b.toString('latin1', 12, 16) === 'VP8X' ? [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };
const project = mkdtempSync(join(tmpdir(), 'vithree-capture-')), file = (n) => join(project, 'films/assets', n);
let site;
test.before(async () => { site = await serveSite(); });
test.after(async () => { await site.close(); rmSync(project, { recursive: true, force: true }); });

test('bayraklar yazıldıkları sırada okunur; bilinmeyen ve değersiz bayrak hata verir', () => {
  const o = parseCapture(['http://x.example', '--click', 'text=A', '--wait', '200', '--type=#q=a=b', '--click', '#b', '--selector', '#p', '--dark']);
  assert.deepEqual([o.url, o.steps, o.selectors, o.dark], ['http://x.example', [{ click: 'text=A' }, { wait: '200' }, { type: '#q=a=b' }, { click: '#b' }], ['#p'], true]);
  assert.throws(() => parseCapture(['x', '--clik', 'a']), /Unknown option --clik/);
  assert.throws(() => parseCapture(['x', '--click', '--dark']), /--click needs a value/);
});

test('uzun sayfa: ölçüler, bölümler, renkler; yalnız verilen kök istenir', async () => {
  const cap = await capture(site.url, { project, scroll: true, selectors: ['#send'] }), { brand } = await brandOf(cap);
  assert.equal(cap.page.image, 'quillmoor/page.webp');
  assert.deepEqual(webp(file('quillmoor/view.webp')), [2880, 1800]);
  assert.deepEqual(webp(file('quillmoor/page.webp')), [2880, cap.page.height * 2]);
  assert.equal(cap.info.sections[0].title, 'One line is the whole form');
  for (const s of cap.info.sections) assert.ok(s.region.every((v) => v >= 0 && v <= 1) && s.region[1] + s.region[3] <= 1.001, s.title);
  assert.equal(cap.info.colors.accent, '#f0502a');
  assert.equal(cap.elements[0].region.length, 4);
  assert.deepEqual([brand.name, brand.logo, brand.handle], ['Quillmoor', 'quillmoor/icon.svg', 'quillmoor.example']);
  assert.ok(!site.log.some((p) => /app|walk/.test(p)), 'bağlantılar izlenmez');
});

test('adımlar: her tıklama bir görüntü, tıklanan yer kesir olarak; telefon ekranı 1170 × 2325', async () => {
  const cap = await capture(`${site.url}/walk.html`, { project, out: 'films/assets/walk', device: 'phone', steps: [{ click: 'text=Walks' }, { wait: '50' }, { click: 'text=Log' }] });
  assert.deepEqual(cap.steps.map((s) => [s.before, s.image]), [['walk/view.webp', 'walk/step-1.webp'], ['walk/step-1.webp', 'walk/step-2.webp']]);
  assert.ok(cap.steps.every((s) => s.at[1] > 0.88 && s.at[1] < 1));
  assert.deepEqual(webp(file('walk/step-2.webp')), [1170, 2325]);
});

test('new --from: şablon sayfayla dolar, uydurma sayı yazmaz', async () => {
  const { spec, file: f } = await newFrom('mine', 'website-launch', ['mine', '--template', 'website-launch', '--from', site.url, '--format=reel'], { project, repo: false });
  assert.ok(existsSync(f));
  assert.deepEqual([spec.template, spec.format, spec.headline, spec.product.kind, spec.features.length, 'stat' in spec], ['website-launch', 'reel', 'Invoices that chase themselves.', 'browser', 3, false]);
  assert.ok(existsSync(file(spec.product.screens[0].image)));
  // Aynı cümle iki kez geçmez; çağrı sayfanın kapanış başlığını ve ana düğmesini alır.
  assert.deepEqual([spec.tagline, spec.cta.title, spec.cta.button], ['Write one line, get a finished invoice.', 'Get paid. Stay friends.', 'Start free']);
  const said = [spec.headline, spec.tagline, spec.cta.title, spec.cta.button, ...spec.features.flatMap((x) => [x.title, x.body])];
  assert.equal(new Set(said).size, said.length);
  assert.ok(said.every((t) => t && t.length <= 60), said.join(' | '));
});

test('sayfa az şey söylüyorsa: tekrar yerine marka adıyla kısa çağrı', () => {
  const cap = (o) => [{ device: 'desktop', view: { image: 'a/view.webp' }, page: null, steps: [], info: { title: 'Humm', headline: 'Sound that fits.', description: 'Sound that fits', button: null, sections: [], ...o } }], brand = { name: 'Humm', handle: 'humm.example' };
  for (const t of ['website-launch', 'saas-demo', 'app-launch']) { const s = fillTemplate(t, cap(), brand); assert.deepEqual([s.headline, 'tagline' in s, s.cta.title, s.cta.button], ['Sound that fits.', false, 'Try Humm today', 'Try it now'], t); }
  const s = fillTemplate('website-launch', cap({ sections: [{ title: 'Sound that fits.', body: 'Three sizes. Three sizes.', visual: true, region: [0, 0, 1, 0.2] }] }), brand);
  assert.deepEqual(s.features, [{ title: 'Three sizes.', zoom: [0, 0, 1, 0.2] }]);
});

test('slogan bütün bir cümledir: uzun cümle virgülden kesilmez, sığan bir sonraki alınır', () => {
  const of = (o) => fillTemplate('website-launch', [{ device: 'desktop', view: { image: 'a/view.webp' }, page: null, steps: [], info: { title: 'Humm | Quiet speakers', headline: 'Sound', button: null, sections: [], ...o } }], { name: 'Humm', handle: 'humm.example' }).tagline;
  const long = 'Humm makes small speakers for kitchens, studios and long train rides, with a battery that lasts the whole week.';
  assert.equal(of({ description: `${long} Built by hand in Porto.` }), 'Built by hand in Porto.');
  assert.equal(of({ description: long }), 'Quiet speakers');
});
test('çerez bandı: söylenir, kendiliğinden basılmaz; düğmesi sahne olmaz; --hide resimden çıkarır', async () => {
  const url = `${site.url}/cookies.html`, run = async (o) => { const logs = []; const cap = await capture(url, { project, out: 'films/assets/cookies', scroll: true, log: (l) => logs.push(l), ...o }); return { cap, said: logs.join('\n') }; };
  assert.match((await run({})).said, /cookie or consent banner covers \d+% .*--hide "#cookies"/);
  const click = await run({ steps: [{ click: 'text=Only necessary' }, { click: 'text=Start free' }] });
  assert.ok(!/banner/.test(click.said));
  assert.deepEqual(click.cap.steps.map((s) => s.label), ['Start free']);
  assert.equal(click.cap.info.headline, 'Billed yearly', 'uzun sayfa tıklamalardan sonra çekilir');
  const hid = await run({ hide: ['#cookies', '.nothing'] });
  assert.ok(!/banner/.test(hid.said)); assert.match(hid.said, /--hide "\.nothing": nothing/);
  await assert.rejects(run({ hide: ['#('] }), /not a CSS selector/);
});

test('new --from: ad başlıkların ortak parçasından ya da logodan, düğme menüden değil, renkler sayfanın markasından', async () => {
  const { spec } = await newFrom('rota', 'website-launch', ['rota', '--from', `${site.url}/cookies.html`, '--hide', '#cookies'], { project, repo: false });
  assert.deepEqual([spec.brand.name, spec.brand.handle, spec.cta.button, spec.cta.title], ['Harrowgate', 'harrowgate.example', 'Start free', 'Take Sunday back']);
  assert.ok(!JSON.stringify(spec).includes('…'));
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(spec.brand.colors.bg[0].slice(i, i + 2), 16)); assert.ok(r < g && r < b, `fon turkuaz: ${spec.brand.colors.bg}`);
  assert.equal(brandName({ titles: ['Dashboard — Tidewick', 'Tidewick — rotas for cafés'], root: false }), 'Tidewick');
  assert.equal(brandName({ titles: ['Dashboard | Tidewick'], root: false }), 'Tidewick');
  assert.equal(brandName({ titles: ['Tidewick – rotas'], root: true }), 'Tidewick');
});

test('hatalar: dosya adresi, cevapsız sunucu, klasör dışı çıktı, olmayan öge, uygun olmayan şablon', async () => {
  await assert.rejects(capture('file:///etc/hosts', { project }), /Only http/);
  await assert.rejects(capture('http://127.0.0.1:9', { project }), /dev server running|Could not open/);
  await assert.rejects(capture(site.url, { project, out: '../x' }), /inside films\/assets/);
  await assert.rejects(capture(site.url, { project, steps: [{ click: 'text=Nowhere' }] }), /--click "text=Nowhere"/);
  await assert.rejects(newFrom('x', 'reel', ['x', '--from', site.url], { project, repo: false }), /website-launch, saas-demo, app-launch, changelog/);
});

test('marka renkleri: vurgu ve zemin sayfadaki gibi kalır', () => {
  const b = brandColors({ background: '#fbf9f4', accent: '#e4572e', text: '#1c1b2e' });
  assert.equal(b.accent, '#e4572e'); assert.equal(b.bg[0], '#fbf9f4');
  for (const h of b.bg) { const [r, g, k] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); assert.ok(r - k < 14 && r >= g && g >= k && k > 215, h); } // krem krem kalır, şeftaliye dönmez
  const d = brandColors({ background: '#12121f', accent: '#e4572e', text: '#cfcde4' }); assert.equal(d.accent, '#e4572e');
});
