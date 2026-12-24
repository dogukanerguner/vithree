#!/usr/bin/env node
// Stüdyonun kaydetme uç noktaları gerçek bir geliştirme sunucusunda, geçici bir proje klasöründe sınanır
// (tarayıcı gerekmez): node tests/studio-server.mjs
// Yol denetimleri işletim sistemine bağlıdır (ayraç, sürücü harfi, aygıt adları, sembolik bağ): CI üç sistemde de çalıştırır.
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, existsSync, rmSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const project = mkdtempSync(join(realpathSync(tmpdir()), 'vithree-studio-'));
const outside = mkdtempSync(join(realpathSync(tmpdir()), 'vithree-outside-'));
process.env.VITHREE_PROJECT = project; // vite.config.js bunu okur
mkdirSync(join(project, 'films'));
writeFileSync(join(project, 'films', 'a.json'), '{ "set": "meadow" }\n');
writeFileSync(join(outside, 'secret.json'), '{ "secret": true }\n');
writeFileSync(join(project, 'secret.json'), '{ "secret": true }\n');

const { createServer } = await import('vite');
const server = await createServer({ root, logLevel: 'silent', server: { port: 0, host: '127.0.0.1', open: false } });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;

let failed = 0;
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? '✔' : '✖'} ${name}${ok ? '' : `\n    beklenen ${JSON.stringify(want)}\n    gelen    ${JSON.stringify(got)}`}`);
};
const head = { 'X-Vithree-Studio': '1', Origin: origin };
const get = async (path, headers = head) => { const r = await fetch(origin + path, { headers }); return [r.status, await r.json()]; };
const save = async (body, headers = {}) => {
  const r = await fetch(`${origin}/__studio/save`, { method: 'POST', headers: { ...head, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return r.status;
};
const read = (name) => readFileSync(join(project, 'films', name), 'utf8');

try {
  const [ls, list] = await get('/__studio/list');
  check('liste: proje klasöründeki film görünür', [ls, list.inRepo, list.films.map((f) => f.name), list.templates.length > 5], [200, false, ['a.json'], true]);
  check('oku: film metni aynen döner', await get('/__studio/file?dir=films&name=a.json'), [200, { text: '{ "set": "meadow" }\n', writable: true }]);

  check('kaydet: var olan film yerinde yazılır', [await save({ name: 'a.json', text: '{ "set": "night" }\n' }), read('a.json')], [200, '{ "set": "night" }\n']);
  check('kaydet: yeni film oluşturulur; ikinci kez oluşturulamaz', [await save({ name: 'b.json', text: '{}', create: true }), read('b.json'), await save({ name: 'b.json', text: '{ "x": 1 }', create: true }), read('b.json')], [200, '{}', 409, '{}']);
  check('kaydet: olmayan film (create olmadan) 404, geçersiz JSON 422', [await save({ name: 'nope.json', text: '{}' }), await save({ name: 'a.json', text: '{ oops' })], [404, 422]);
  // Büyük/küçük harf: ayrım yapmayan dosya sistemlerinde (Windows, macOS) "B.json" var olan b.json'dur; üzerine yazılmaz.
  const upper = await save({ name: 'B.json', text: '{ "y": 2 }', create: true });
  check('kaydet: yalnızca harf büyüklüğü farklı ad var olan dosyayı ezmez', [[200, 409].includes(upper), read('b.json')], [true, '{}']);

  // Klasörden çıkan her ad reddedilir: iki ayraç da, sürücü harfi, UNC, üst klasör, gizli dosya, başka uzantı, akış adı, aygıt adı.
  const bad = ['../secret.json', '..\\secret.json', 'sub/x.json', 'sub\\x.json', '/etc/x.json', 'C:\\x.json', 'C:x.json', '\\\\server\\share\\x.json', '.hidden.json', 'a.json.txt', 'a.txt', 'a..json', 'a.json:stream.json', 'a.json ', 'a.json.', 'con.json', 'NUL.json', 'com1.json', 'lpt9.x.json', '', 'x~1.json', '%2e%2e%2fsecret.json'];
  const statuses = [];
  for (const name of bad) statuses.push(await save({ name, text: '{ "hacked": true }', create: true }), await save({ name, text: '{ "hacked": true }' }));
  check('kaydet: klasörden çıkan ya da kural dışı adlar 400 ile reddedilir', statuses.filter((s) => s !== 400), []);
  const reads = [];
  for (const name of bad) reads.push((await get(`/__studio/file?dir=films&name=${encodeURIComponent(name)}`))[0]);
  check('oku: aynı adlar okunamaz', reads.filter((s) => s !== 400), []);
  check('kaydet: dışarıdaki dosyalar değişmedi, klasör dışında yeni dosya yok', [readFileSync(join(project, 'secret.json'), 'utf8'), readFileSync(join(outside, 'secret.json'), 'utf8'), existsSync(join(project, 'x.json')), existsSync(join(project, 'films', 'sub'))], ['{ "secret": true }\n', '{ "secret": true }\n', false, false]);

  // Sembolik bağ films/ dışını gösteriyorsa okunmaz ve yazılmaz. Windows'ta bağ kurmak yetki ister: kurulamazsa bu adım atlanır.
  let linked = true;
  try { symlinkSync(join(outside, 'secret.json'), join(project, 'films', 'link.json'), 'file'); } catch (e) { linked = false; console.log(`  (sembolik bağ kurulamadı: ${e.code}; bağ sınaması atlandı)`); }
  if (linked) {
    check('bağ: films/ dışını gösteren sembolik bağ okunmaz, yazılmaz, yeniden oluşturulmaz', [(await get('/__studio/file?dir=films&name=link.json'))[0], await save({ name: 'link.json', text: '{ "hacked": true }' }), await save({ name: 'link.json', text: '{ "hacked": true }', create: true }), readFileSync(join(outside, 'secret.json'), 'utf8')], [403, 403, 403, '{ "secret": true }\n']);
  }

  // Köken denetimleri: başlık, Origin ve içerik türü.
  check('köken: özel başlık, eşleşen Origin ve JSON içerik türü zorunlu', [
    (await get('/__studio/list', {}))[0],
    await save({ name: 'a.json', text: '{}' }, { 'X-Vithree-Studio': '' }),
    await save({ name: 'a.json', text: '{}' }, { Origin: 'http://evil.example' }),
    await save({ name: 'a.json', text: '{}' }, { 'Content-Type': 'text/plain' }),
    read('a.json'),
  ], [403, 403, 403, 415, '{ "set": "night" }\n']);
} finally {
  await server.close();
  rmSync(project, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
