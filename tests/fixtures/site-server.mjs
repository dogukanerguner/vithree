// Kurgusal ürün sitesinin (tests/fixtures/site) yerel sunucusu: `vithree capture` sınamaları ve hazır reklamların ekran görüntüleri bununla çekilir.
//   node tests/fixtures/site-server.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = resolve(dirname(fileURLToPath(import.meta.url)), 'site'), fonts = resolve(dirname(createRequire(import.meta.url).resolve('@fontsource/inter/package.json')), 'files');
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** Sunucuyu açar → { url, close, log }: log, istenen adreslerin listesidir. */
export function serveSite(port = 0) {
  const log = [];
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    log.push(path);
    const base = path.startsWith('/fonts/') ? fonts : site, file = resolve(base, `.${path.startsWith('/fonts/') ? path.slice(6) : path === '/' ? '/index.html' : path}`);
    const data = file.startsWith(base + sep) ? await readFile(file).catch(() => null) : null;
    res.writeHead(data ? 200 : 404, { 'content-type': data ? TYPES[extname(file)] ?? 'application/octet-stream' : 'text/plain' });
    res.end(data ?? 'not found');
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}`, log, close: () => new Promise((r) => { server.close(r); server.closeAllConnections(); }) })));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(`${(await serveSite(+(process.argv[2] ?? 4173))).url}  (Ctrl+C to stop)`);
